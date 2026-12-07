import { Op, fn, where, col, literal, Filterable, Includeable } from "sequelize";
import { dayBounds } from "../../helpers/AppTime";

import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import sequelize from "../../database";
import Queue from "../../models/Queue";
import User from "../../models/User";
import ShowUserService from "../UserServices/ShowUserService";
import Whatsapp from "../../models/Whatsapp";
import Tag from "../../models/Tag";
import UserQueue from "../../models/UserQueue";
import { portable } from "../../helpers/sqlDialect";
import { Role, SEGMENTS_OF, isManagerRole } from "../../helpers/Roles";
import { connectionScopeOf, ticketScopeWhere } from "../../helpers/ConnectionScope";
import { remember } from "../../helpers/TtlCache";
import { ticketPoloSql, ticketPolosOf } from "../../helpers/TicketPoloScope";
import { isQueueMode, queueTicketSql } from "../../helpers/LeadQueue";
import { ListFilters, filterConditions, orderOf } from "../../helpers/TicketListFilters";

// who sees which numbers and sectors changes rarely: the lists of one person read it from memory for a few seconds
// (each new message makes every open screen count its chips again)
const SCOPE_TTL = 5000;

interface Request {
  searchParam?: string;
  pageNumber?: string;
  status?: string;
  date?: string;
  showAll?: string;
  userId: string;
  withUnreadMessages?: string;
  groups?: string;
  queueIds: number[];
  tagId?: string;
  archived?: string;
  historical?: string;
  // only the total (chip counters): no rows are loaded
  countOnly?: boolean;
  // who is asking: lists follow the same visibility rules as opening a conversation
  role?: Role;
  // administration and coordination only: every sector (not just their own), and the view of one attendant / one connection
  allQueues?: string;
  communities?: string;
  attendantId?: string;
  connectionId?: string;
  // "true": the common queue's own list (consultants and the administration; helpers/LeadQueue): the conversations nobody attends yet of the
  // people who are in the queue, whichever sector or number they came to
  fila?: string;
  // the extra filters and order of the new inbox (helpers/TicketListFilters): they only narrow what the person already sees
  filters?: ListFilters;
  // with countOnly: how many of that same list meet each condition (constants of helpers/TicketListFilters), in one query
  aggregate?: Record<string, string>;
}

interface Response {
  tickets: Ticket[];
  count: number;
  hasMore: boolean;
  totals?: Record<string, number>;
}

const ListTicketsService = async ({
  searchParam = "",
  pageNumber = "1",
  queueIds,
  status,
  date,
  showAll,
  userId,
  withUnreadMessages,
  groups,
  tagId,
  archived,
  historical,
  countOnly,
  role,
  allQueues,
  communities,
  attendantId,
  connectionId,
  fila,
  filters = {},
  aggregate
}: Request): Promise<Response> => {
  let whereCondition: Filterable["where"] =
    historical === "true"
      ? {}
      : {
          [Op.or]: [{ userId }, { status: "pending" }],
          queueId: { [Op.or]: [queueIds, null] }
        };
  let includeCondition: Includeable[];

  includeCondition = [
    {
      model: Contact,
      as: "contact",
      attributes: ["id", "name", "number", "profilePicUrl", "channel", "isStaff", "isPersonal", "kind", "parentGroupId", "readOnly"],
      // the search filters on the contact's name and number, so the count query must join it too
      required: !!searchParam
    },
    {
      // who is attending: the list shows the attendant's label, also after a reload (not only on live updates)
      model: User,
      as: "user",
      attributes: ["id", "name"],
      required: false
    },
    {
      model: Queue,
      as: "queue",
      attributes: ["id", "name", "color"]
    },
    {
      model: Whatsapp,
      as: "whatsapp",
      attributes: ["name", "channel"]
    },
    {
      model: Tag,
      as: "tags",
      attributes: ["id", "name", "color"],
      through: { attributes: [] },
      required: !!tagId
        ? true
        : false,
      ...(tagId ? { where: { id: tagId } } : {})
    }
  ];

  const queueMode = await isQueueMode();
  // (off, or a profile that does not take from it: an empty queue, never the ordinary list)
  if (fila === "true" && !(queueMode && (role === "consultor" || role === "admin"))) return { tickets: [], count: 0, hasMore: false };
  if (fila === "true") {
    const queueWhere: any = {
      [Op.and]: [
        { status: "pending", archivedAt: { [Op.is]: null }, isHistorical: false },
        literal(queueTicketSql('"Ticket"')),
        literal(`NOT EXISTS (SELECT 1 FROM "Contacts" kc WHERE kc."id" = "Ticket"."contactId" AND kc."kind" = 'channel')`)
      ]
    };
    queueWhere[Op.and].push(...filterConditions(filters));
    if (countOnly) return { tickets: [], count: await Ticket.count({ where: queueWhere }), hasMore: false };
    const qLimit = 40;
    const qOffset = qLimit * (+pageNumber - 1);
    const { count: qCount, rows: qTickets } = await Ticket.findAndCountAll({
      where: queueWhere,
      include: includeCondition,
      distinct: true,
      limit: qLimit,
      offset: qOffset,
      // the oldest first: who waited longest is answered first (or the order asked for)
      order: [...(orderOf(filters) || [["createdAt", "ASC"]]), ["id", "ASC"]] as any
    });
    return { tickets: qTickets, count: qCount, hasMore: qCount > qOffset + qTickets.length };
  }

  const manager = isManagerRole(role);
  // the whole team in one place: a manager is not limited to the sectors they belong to
  const queueScope: any = manager && allQueues === "true" ? {} : { queueId: { [Op.or]: [queueIds, null] } };

  if (showAll === "true" && historical !== "true") {
    whereCondition = { ...queueScope };
  }

  if (status && historical !== "true") {
    whereCondition = {
      ...whereCondition,
      status
    };
  }

  // communities have their own view; the Grupos filter keeps ordinary groups only
  const communityCond = literal(`EXISTS (SELECT 1 FROM "Contacts" cc WHERE cc."id" = "Ticket"."contactId" AND (cc."kind" = 'community' OR cc."parentGroupId" IS NOT NULL))`);
  const notCommunityCond = literal(`NOT EXISTS (SELECT 1 FROM "Contacts" cc WHERE cc."id" = "Ticket"."contactId" AND cc."kind" = 'community')`);
  if (communities === "only") whereCondition = { [Op.and]: [whereCondition, { isGroup: true }, communityCond] } as any;
  else if (groups === "only") whereCondition = { [Op.and]: [whereCondition, { isGroup: true }, notCommunityCond] } as any;

  // groups live under their own filter so they never bury private chats
  if (groups === "exclude") whereCondition = { ...whereCondition, isGroup: false };

  if (searchParam) {
    // the search of the whole system (helpers/Search): no accents, no capitals, the words in any order ("mae vitor" finds "Mãe do Vitor")
    const { searchSql } = await import("../../helpers/Search");
    const person = searchSql(searchParam, ['"contact"."name"'], ['"contact"."number"']);
    const or: any[] = person ? [literal(person)] : [];
    // looking inside messages needs at least 3 letters (shorter than that matches everything and is slow);
    // EXISTS stops at the first hit instead of joining every message of every conversation
    const inMessages = String(searchParam).trim().length >= 3 ? searchSql(searchParam, ['sm."body"']) : null;
    if (inMessages) or.push(literal(`EXISTS (SELECT 1 FROM "Messages" sm WHERE sm."ticketId" = "Ticket"."id" AND sm."isDeleted" = false AND ${inMessages})`));
    if (or.length) whereCondition = { ...whereCondition, [Op.or]: or };
  }

  if (date) {
    whereCondition = {
      ...whereCondition,
      createdAt: {
        [Op.between]: [+dayBounds(date).start, +dayBounds(date).end]
      }
    };
  }

  if (withUnreadMessages === "true") {
    const user = await ShowUserService(userId);
    const userQueueIds = user.queues.map(queue => queue.id);

    whereCondition = {
      ...(manager && showAll === "true" ? {} : { [Op.or]: [{ userId }, { status: "pending" }] }),
      ...(manager && allQueues === "true" ? {} : { queueId: { [Op.or]: [manager && showAll === "true" ? queueIds : userQueueIds, null] } }),
      unreadMessages: { [Op.gt]: 0 }
    };
  }

  // the unread view rebuilt the filter above: the Grupos / private-only choice still applies
  if (withUnreadMessages === "true") {
    if (communities === "only") whereCondition = { [Op.and]: [whereCondition, { isGroup: true }, communityCond] } as any;
    else if (groups === "only") whereCondition = { [Op.and]: [whereCondition, { isGroup: true }, notCommunityCond] } as any;
    if (groups === "exclude") whereCondition = { ...whereCondition, isGroup: false };
  }

  // channels (newsletters) and similar feeds are not conversations
  whereCondition = {
    [Op.and]: [whereCondition, literal(`NOT EXISTS (SELECT 1 FROM "Contacts" kc WHERE kc."id" = "Ticket"."contactId" AND kc."kind" = 'channel')`)]
  } as any;

  // a manager can look at one attendant's conversations or one connection's
  if (manager && Number(attendantId)) whereCondition = { [Op.and]: [whereCondition, { userId: Number(attendantId) }] } as any;
  if (manager && Number(connectionId)) whereCondition = { [Op.and]: [whereCondition, { whatsappId: Number(connectionId) }] } as any;

  // archived conversations only show in their own view
  whereCondition = {
    [Op.and]: [whereCondition, { archivedAt: archived === "true" ? { [Op.ne]: null } : { [Op.is]: null } }]
  } as any;

  // the consultant and the tutor must not see each other's conversations, not even in the list:
  // own conversations plus the ones still waiting for someone (coordination also reads colleagues')
  if (role && !isManagerRole(role)) {
    const me = Number(userId);
    const segments = SEGMENTS_OF[role] || [];
    const bySegment: any[] = [{ userId: me }, { segment: { [Op.in]: segments } }];
    if (segments.includes("sales")) bySegment.push({ segment: { [Op.is]: null } });
    const scope: any[] = [{ [Op.or]: bySegment }];
    if (role !== "coordenacao") scope.push({ [Op.or]: [{ userId: me }, { userId: { [Op.is]: null } }] });
    // the official number (WhatsApp Cloud API) is shared by the whole team: there each person only sees the conversations given to them and the
    // ones waiting in a queue of theirs (the polo's), never the ones the AI is still attending nor a colleague's
    const official = await remember("scope:official-numbers", SCOPE_TTL, async () => (await Whatsapp.findAll({ where: { channel: "whatsapp_cloud" } as any, attributes: ["id"] })).map(w => w.id));
    if (official.length) {
      const mine = await remember(`scope:queues:${me}`, SCOPE_TTL, async () => (await UserQueue.findAll({ where: { userId: me }, attributes: ["queueId"] })).map(q => q.queueId));
      scope.push({
        [Op.or]: [
          { whatsappId: { [Op.notIn]: official } },
          { whatsappId: { [Op.is]: null } },
          { userId: me },
          { userId: { [Op.is]: null }, aiActive: { [Op.not]: true }, queueId: { [Op.in]: mine.length ? mine : [0] } }
        ]
      });
    }
    whereCondition = { [Op.and]: [whereCondition, ...scope] } as any;
  }

  // the coordination and the relationship team: the conversations given to them and the ones of their polos, never another polo's nor
  // the ones with no polo (helpers/TicketPoloScope); the same rule covers the search and the counts
  const polos = role ? await remember(`scope:ticket-polos:${userId}:${role}`, SCOPE_TTL, () => ticketPolosOf(role, Number(userId))) : null;
  if (polos) {
    whereCondition = { [Op.and]: [whereCondition, { [Op.or]: [{ userId: Number(userId) }, literal(ticketPoloSql(polos, role === "relacionamento"))] }] } as any;
  }

  // groups, communities and private chats follow the connection: nobody reads another number's groups or personal chats
  const byConnection = ticketScopeWhere(await remember(`scope:connections:${userId}:${role || ""}`, SCOPE_TTL, () => connectionScopeOf(userId, role)), userId, queueMode);
  if (byConnection) whereCondition = { [Op.and]: [whereCondition, byConnection] } as any;

  // pins come first: the ones this person made in the system, and the ones pinned on the phone's WhatsApp
  const pinnedSql = literal(
    portable(`(EXISTS (SELECT 1 FROM TicketPins tp WHERE tp.ticketId = Ticket.id AND tp.userId = ${Number(userId) || 0}) OR Ticket.waPinned = TRUE)`)
  );

  const limit = 40;
  const offset = limit * (+pageNumber - 1);

  // History (conversations copied from the phone) has its own view, and only the administrator and the person
  // who owns the number may open it: it is that person's personal chat history. "all" is the WhatsApp-like view:
  // every live conversation plus the history the person is allowed to see, newest first, pinned on top.
  // the person's own number (QR Code): the chats copied from the phone that are recent come open, with that person, and show in the
  // usual lists as on the phone ("Atendendo"); the rest of the history stays in its own view
  const mineCopied: any = {
    isHistorical: true,
    userId: Number(userId) || 0,
    [Op.and]: [literal(portable(`Ticket.whatsappId IN (SELECT w.id FROM Whatsapps w WHERE w.ownerId = ${Number(userId) || 0})`))]
  };
  let finalWhere: any = { [Op.and]: [whereCondition || {}, { [Op.or]: [{ isHistorical: false }, mineCopied] }] };
  if (historical === "true" || historical === "all") {
    const owned =
      role === "admin"
        ? null
        : (await Whatsapp.findAll({ where: { ownerId: Number(userId) }, attributes: ["id"] })).map(w => w.id);
    // the connection and the attendant chosen in the filters also narrow the history (a copied chat has no attendant)
    const filterConnection = manager && Number(connectionId) ? Number(connectionId) : null;
    const filterAttendant = manager && Number(attendantId) ? Number(attendantId) : null;
    const historyConnection: any =
      filterConnection !== null
        ? { whatsappId: owned === null || owned.includes(filterConnection) ? filterConnection : { [Op.in]: [0] } }
        : owned === null
          ? {}
          : { whatsappId: { [Op.in]: owned.length ? owned : [0] } };
    const history: any = {
      isHistorical: true,
      // a copied chat with nothing in it (only WhatsApp system lines) is noise; empty groups stay, they are listed on purpose
      [Op.or]: [{ isGroup: true }, { lastMessageId: { [Op.ne]: null } }],
      ...historyConnection,
      ...(filterAttendant !== null ? { userId: filterAttendant } : {}),
      // the Grupos / private-only views apply to the history as well
      ...(groups === "only" ? { isGroup: true } : groups === "exclude" ? { isGroup: false } : {})
    };
    // (and the communities stay in their own view there too)
    const historyView: any = communities === "only" ? { [Op.and]: [history, { isGroup: true }, communityCond] } : groups === "only" ? { [Op.and]: [history, notCommunityCond] } : history;
    finalWhere =
      historical === "true"
        ? { [Op.and]: [whereCondition || {}, historyView] }
        : { [Op.or]: [{ [Op.and]: [whereCondition || {}, { isHistorical: false }] }, historyView] };
  }

  // the extra filters of the inbox come last, over the live list AND the history: they can only narrow
  const extra = filterConditions(filters);
  if (extra.length) finalWhere = { [Op.and]: [finalWhere, ...extra] };

  if (countOnly) {
    // a counter only joins what it filters on (the contact for a search, the tags for a tag): the other joins are only for showing
    // rows, and with them every chip of the screen cost a five-table COUNT DISTINCT on each new message
    const countInclude = includeCondition.filter((inc: any) => (inc.as === "contact" && !!searchParam) || (inc.as === "tags" && !!tagId));
    if (aggregate) {
      const include = countInclude.map((inc: any) => ({ ...inc, attributes: [], ...(inc.as === "tags" ? { through: { attributes: [] } } : {}) }));
      const attributes = Object.entries(aggregate).map(([key, condition]) => [literal(`COUNT(DISTINCT "Ticket"."id") FILTER (WHERE ${condition})`), key] as any);
      const [row] = (await Ticket.findAll({ where: finalWhere as any, include, attributes, raw: true })) as any[];
      const totals = Object.fromEntries(Object.keys(aggregate).map(key => [key, Number(row?.[key] || 0)]));
      return { tickets: [], count: 0, hasMore: false, totals };
    }
    const total = await Ticket.count({ where: finalWhere as any, include: countInclude, distinct: countInclude.length > 0, col: "id" });
    return { tickets: [], count: total, hasMore: false };
  }

  const { count, rows: tickets } = await Ticket.findAndCountAll({
    where: finalWhere as any,
    include: includeCondition,
    distinct: true,
    limit,
    offset,
    attributes: { include: [[pinnedSql, "pinned"]] },
    // the order of the phone: the chat time WhatsApp gives (or our last message, when it is newer or the channel has none); the id settles a tie so pages never repeat a chat
    order: orderOf(filters) ? [[pinnedSql, "DESC"], ...(orderOf(filters) as any[]), ["id", "ASC"]] : [[pinnedSql, "DESC"], [literal('GREATEST(COALESCE("Ticket"."waChatTimestamp", to_timestamp(0)), COALESCE("Ticket"."lastMessageAt", "Ticket"."updatedAt"))'), "DESC"], ["id", "DESC"]]
  });

  const hasMore = count > offset + tickets.length;

  return {
    tickets,
    count,
    hasMore
  };
};

export default ListTicketsService;
