import { searchSql } from "../../helpers/Search";
import { Sequelize, Op } from "sequelize";
import Contact from "../../models/Contact";

interface Request {
  searchParam?: string;
  pageNumber?: string;
  // the groups the person may see (see ConnectionScope)
  scope?: any | null;
  // people: persons and companies; groups: groups and communities (channels are neither); nothing: everything
  kind?: "people" | "groups";
}

interface Response {
  contacts: Contact[];
  count: number;
  hasMore: boolean;
}

// the search of the contacts screen (name or number); the spreadsheet of contacts uses the same one
export const contactsSearchWhere = (searchParam = "") => {
  // the search of the whole system (helpers/Search): "mae vitor" finds "Mãe do Vitor"; digits find the number in any mask
  const cond = searchSql(searchParam, ['"Contact"."name"'], ['"Contact"."number"']);
  return cond ? { [Op.and]: [Sequelize.literal(cond)] } : {};
};

const ListContactsService = async ({
  searchParam = "",
  pageNumber = "1",
  scope = null,
  kind
}: Request): Promise<Response> => {
  const kindWhere: any[] =
    kind === "people"
      ? [{ isGroup: false }, { [Op.or]: [{ kind: { [Op.in]: ["person", "business"] } }, { kind: { [Op.is]: null } }] }]
      : kind === "groups"
        ? [{ isGroup: true }, { [Op.or]: [{ kind: { [Op.ne]: "channel" } }, { kind: { [Op.is]: null } }] }]
        : [];
  // nothing typed: no filter at all (a LIKE '%%' would still make the database read every name)
  const parts: any[] = [...(searchParam.trim() ? [contactsSearchWhere(searchParam)] : []), ...(scope ? [scope] : []), ...kindWhere];
  const whereCondition: any = parts.length > 1 ? { [Op.and]: parts } : parts[0] || {};
  const limit = 20;
  const offset = limit * (+pageNumber - 1);

  const { count, rows: contacts } = await Contact.findAndCountAll({
    where: whereCondition,
    limit,
    offset,
    order: [["name", "ASC"]]
  });

  const hasMore = count > offset + contacts.length;

  return {
    contacts,
    count,
    hasMore
  };
};

export default ListContactsService;
