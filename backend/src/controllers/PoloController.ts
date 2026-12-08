import { logger } from "../utils/logger";
import { Request, Response } from "express";

import { Op, col, fn } from "sequelize";
import AppError from "../errors/AppError";
import { assertRoom, installPlanLimit, planLimits } from "../helpers/Plan";
import Polo from "../models/Polo";
import PoloMember from "../models/PoloMember";
import Queue from "../models/Queue";
import User from "../models/User";
import Lead from "../models/Lead";
import Ticket from "../models/Ticket";
import { POLO_FUNCTIONS, roleOf } from "../helpers/Roles";
import { newSiaaCode } from "../services/PoloServices/SiaaCodes";
import { poloIdsOf, seesEveryPolo } from "../middleware/scope";
import { tutorsOfPolo } from "../services/PoloServices/TutorsOfPolo";
import PoloCoverage from "../models/PoloCoverage";
import { cityKeyOf, forgetPolos, stateOf } from "../services/PoloServices/ResolvePolo";
import syncPoloQueues from "../services/PoloServices/SyncPoloQueues";
import sequelize from "../database";
import Course from "../models/Course";
import PoloCourseOffer from "../models/PoloCourseOffer";
import { OFFER_MODALITIES } from "../services/PoloServices/Offers";
import { poloInstitutionIds, setPoloInstitutions } from "../services/PoloServices/Institutions";

// the Wallet ID of the polo's Efí account stays out of every polo screen (Configurações → Pagamentos shows it masked); the code of the SIAA
// goes only to the administrator (the others who need it read it in Boletos, only for their own polos)
const hiddenFrom = (req: Request) => ({ exclude: roleOf(req.user as any) === "admin" ? ["efiPayeeCode"] : ["efiPayeeCode", "siaaCode"] });

const withDetails = [
  {
    model: PoloMember,
    as: "members",
    include: [{ model: User, as: "user", attributes: ["id", "name", "email", "role"] }]
  },
  { model: Queue, as: "queues", attributes: ["id", "name", "color", "role", "autoAssign"] }
];

// tutors of a polo (names only): any signed-in user may need to pick one when confirming an enrollment
export const tutors = async (req: Request, res: Response): Promise<Response> => res.json(await tutorsOfPolo(Number(req.params.id)));

// every tutor of the institution (the enrollment may send the student to a tutor of another polo)
export const allTutors = async (_req: Request, res: Response): Promise<Response> => {
  const { default: User } = await import("../models/User");
  const { Op } = await import("sequelize");
  return res.json(await User.findAll({ where: { role: { [Op.in]: ["tutor", "academico"] } } as any, attributes: ["id", "name"], order: [["name", "ASC"]] }));
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const admin = req.user.role === "admin" || req.user.role === "coordenacao" || req.user.profile === "admin";
  const polos = await Polo.findAll({
    order: [["name", "ASC"]],
    ...(admin
      ? { include: withDetails, attributes: hiddenFrom(req) }
      : { attributes: ["id", "code", "name", "city", "state", "active"] })
  });
  if (!admin) return res.json(polos);
  // how many courses each polo may sell (0 = no restriction: Polos e equipes says "todos os cursos")
  const counts = (await PoloCourseOffer.findAll({ attributes: ["poloId", [fn("COUNT", fn("DISTINCT", col("courseId"))), "n"]], group: ["poloId"], raw: true })) as unknown as Array<{ poloId: number; n: string }>;
  const byPolo = new Map(counts.map(c => [Number(c.poloId), Number(c.n)]));
  return res.json(polos.map(p => ({ ...p.toJSON(), offerCourses: byPolo.get(p.id) || 0 })));
};

const clean = (b: any) => {
  const name = String(b.name || "").trim();
  if (name.length < 2) throw new AppError("ERR_POLO_NAME_REQUIRED", 400);
  const state = b.state ? String(b.state).trim().toUpperCase() : null;
  if (state && !/^[A-Z]{2}$/.test(state)) throw new AppError("ERR_POLO_STATE_INVALID", 400);
  return {
    name,
    code: b.code ? String(b.code).trim() : null,
    city: b.city ? String(b.city).trim() : null,
    state,
    active: b.active === undefined ? true : Boolean(b.active),
    enrollsSemipresencial: Boolean(b.enrollsSemipresencial),
    enrollPoloId: Number(b.enrollPoloId) || null
  };
};

const reload = (req: Request, id: number) => Polo.findByPk(id, { include: withDetails, attributes: hiddenFrom(req) });

export const store = async (req: Request, res: Response): Promise<Response> => {
  const data = clean(req.body);
  if (data.code && (await Polo.findOne({ where: { code: data.code } }))) {
    throw new AppError("ERR_POLO_CODE_DUPLICATED", 409);
  }
  // the code of the SIAA may come with the new polo, from the administrator alone (as PUT /billet-settings/polo-codes). `clean` never
  // takes it, so editing or importing polos does not change codes
  const typed = String(req.body?.siaaCode ?? "").trim();
  if (typed && roleOf(req.user as any) !== "admin") throw new AppError("ERR_NO_PERMISSION", 403);
  const siaaCode = await newSiaaCode(typed);
  // the polos of the plan (resale, MAX_POLOS)
  await assertRoom("polos", () => Polo.count());
  const polo = await Polo.create({ ...data, ...(siaaCode ? { siaaCode } : {}) } as any).catch(err => {
    // two creations at once with the same code: the unique index answers
    if (siaaCode && err?.name === "SequelizeUniqueConstraintError" && JSON.stringify(err?.fields || {}).includes("siaaCode")) throw new AppError("ERR_BILLET_POLO_CODE_TAKEN", 409);
    throw err;
  });
  await syncPoloQueues(polo);
  return res.status(201).json(await reload(req, polo.id));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id);
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  await assertPoloTeam(req, polo.id);
  const data = clean({ ...polo.toJSON(), ...req.body });
  if (data.code && data.code !== polo.code && (await Polo.findOne({ where: { code: data.code } }))) {
    throw new AppError("ERR_POLO_CODE_DUPLICATED", 409);
  }
  if (data.enrollPoloId === polo.id) data.enrollPoloId = null;
  await polo.update(data);
  forgetPolos();
  await syncPoloQueues(polo);
  forgetPolos();
  return res.json(await reload(req, polo.id));
};

// the cities the polo serves (the ones the agent matches a lead's city to)
export const coverage = async (req: Request, res: Response): Promise<Response> => {
  const rows = await PoloCoverage.findAll({ where: { poloId: Number(req.params.id) }, order: [["city", "ASC"]] });
  return res.json(rows.map(r => ({ id: r.id, city: r.city, state: r.state })));
};

// body: { cities: ["Candeias do Jamari - RO", { city: "Itapuã do Oeste", state: "RO" }] } — replaces the whole list of the polo. A city belongs to
// one polo (per state): one already used by another polo is refused, naming it.
export const setCoverage = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id);
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  // the cities decide the polo of a lead: the coordination of another polo would pull its leads (middleware/scope)
  await assertPoloTeam(req, polo.id);
  const list: any[] = Array.isArray(req.body.cities) ? req.body.cities.slice(0, 500) : [];
  const rows = new Map<string, { poloId: number; city: string; cityKey: string; state: string | null }>();
  for (const item of list) {
    const raw = typeof item === "string" ? item : String(item?.city || "");
    const typed = typeof item === "string" ? null : item?.state ? String(item.state).trim().toUpperCase() : null;
    const city = raw.replace(/\s*[-,/]\s*[A-Za-z]{2}\s*$/, "").trim().slice(0, 120);
    const state = typed || stateOf(raw) || polo.state || null;
    const cityKey = cityKeyOf(city);
    if (cityKey.length < 2) continue;
    if (state && !/^[A-Z]{2}$/.test(state)) throw new AppError("ERR_POLO_STATE_INVALID", 400);
    rows.set(`${cityKey}|${state || ""}`, { poloId: polo.id, city, cityKey, state });
  }
  const mine = [...rows.values()];
  if (mine.length) {
    const taken = await PoloCoverage.findAll({ where: { cityKey: mine.map(r => r.cityKey), poloId: { [Op.ne]: polo.id } } as any, include: [{ model: Polo, as: "polo", attributes: ["name"] }] });
    const clash = taken.find(t => rows.has(`${t.cityKey}|${t.state || ""}`));
    if (clash) throw new AppError("ERR_POLO_COVERAGE_DUPLICATED", 409, { city: clash.city, polo: clash.polo?.name || "" });
  }
  await PoloCoverage.destroy({ where: { poloId: polo.id } });
  if (mine.length) await PoloCoverage.bulkCreate(mine as any);
  forgetPolos();
  return coverage(req, res);
};

// What the polo may sell (new EAD regulation, PoloServices/Offers): the active courses of the catalogue and the ones ticked for the polo.
// Nothing ticked = the polo sells everything (opt-in).
export const offers = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id, { attributes: ["id", "name"] });
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  await assertPoloTeam(req, polo.id);
  const [courses, rows] = await Promise.all([
    Course.findAll({ where: { active: true }, attributes: ["id", "name", "modality", "level"], order: [["name", "ASC"]], limit: 2000 }),
    PoloCourseOffer.findAll({ where: { poloId: polo.id }, attributes: ["courseId", "modality"], order: [["courseId", "ASC"]] })
  ]);
  return res.json({
    poloId: polo.id,
    restricted: rows.length > 0,
    courses: courses.map(c => ({ id: c.id, name: c.name, modality: c.modality || null, level: c.level || null })),
    offers: rows.map(r => ({ courseId: r.courseId, modality: r.modality }))
  });
};

// body: { offers: [{ courseId, modality: "ead" | "semipresencial" }] } — replaces the whole list of the polo; an empty list turns the rule off
export const setOffers = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id, { attributes: ["id", "name"] });
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  // what a polo may sell decides what its consultants and the agent offer: only the administration or the coordination of the polo
  await assertPoloTeam(req, polo.id);
  if (!Array.isArray(req.body?.offers) || req.body.offers.length > 4000) throw new AppError("ERR_INVALID_PARAMETER", 400);
  const wanted = new Map<string, { poloId: number; courseId: number; modality: string }>();
  for (const o of req.body.offers) {
    const courseId = Number(o && o.courseId) || 0;
    const modality = String((o && o.modality) || "");
    if (!courseId || !(OFFER_MODALITIES as readonly string[]).includes(modality)) throw new AppError("ERR_INVALID_PARAMETER", 400);
    wanted.set(`${courseId}|${modality}`, { poloId: polo.id, courseId, modality });
  }
  const list = [...wanted.values()];
  const ids = [...new Set(list.map(o => o.courseId))];
  if (ids.length && (await Course.count({ where: { id: ids } })) !== ids.length) throw new AppError("ERR_INVALID_PARAMETER", 400);
  await sequelize.transaction(async transaction => {
    await PoloCourseOffer.destroy({ where: { poloId: polo.id }, transaction });
    if (list.length) await PoloCourseOffer.bulkCreate(list as any, { transaction });
  });
  logger.info(`Cursos do polo #${polo.id} atualizados: ${list.length} ofertas`);
  return offers(req, res);
};

// The universities the polo serves (a polo can serve more than one university of the group): the administration, or the coordination of
// that polo. body of the PUT: { institutionIds: [1, 2] } — replaces the whole list; at least one, each existing and active.
export const institutions = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id, { attributes: ["id"] });
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  await assertPoloTeam(req, polo.id);
  return res.json({ poloId: polo.id, institutionIds: await poloInstitutionIds(polo.id) });
};

export const setInstitutions = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id, { attributes: ["id"] });
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  await assertPoloTeam(req, polo.id);
  const ids = await setPoloInstitutions(polo.id, req.body?.institutionIds);
  logger.info(`Universidades do polo #${polo.id} atualizadas: ${ids.length}`);
  return res.json({ poloId: polo.id, institutionIds: ids });
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id, { include: [{ model: Queue, as: "queues" }] });
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  await assertPoloTeam(req, polo.id);
  const queueIds = (polo.queues || []).map(q => q.id);
  const leads = await Lead.count({ where: { poloId: polo.id } });
  const tickets = queueIds.length ? await Ticket.count({ where: { queueId: queueIds } }) : 0;
  if (leads || tickets) throw new AppError("ERR_POLO_IN_USE", 409);
  await PoloMember.destroy({ where: { poloId: polo.id } });
  await Queue.destroy({ where: { poloId: polo.id } });
  await PoloCoverage.destroy({ where: { poloId: polo.id } });
  await polo.destroy();
  forgetPolos();
  return res.json({ message: "deleted" });
};

// The coordination sees the CRM of its polos only (middleware/scope): it changes the team and the data of the polos it belongs to, never
// puts itself in another polo. The administration changes any polo.
const canChangePolo = async (req: Request, poloId: number): Promise<boolean> =>
  seesEveryPolo(req) || (await poloIdsOf(Number(req.user.id))).includes(poloId);
// the same for the data of the polo itself (name, cities served, deletion, import): the cities decide the polo of the leads
const assertPoloTeam = async (req: Request, poloId: number): Promise<void> => {
  if (!(await canChangePolo(req, poloId))) throw new AppError("ERR_NO_PERMISSION", 403);
};

// the coordination brings into its polo only people of its polos or with no polo yet: a person of another polo is placed by the
// administrator (otherwise a coordination would take a colleague of another polo into its team and then change their password)
const assertMayJoin = async (req: Request, poloId: number, userIds: number[]): Promise<void> => {
  if (seesEveryPolo(req)) return;
  const already = new Set((await PoloMember.findAll({ where: { poloId }, attributes: ["userId"] })).map(m => m.userId));
  const mine = await poloIdsOf(Number(req.user.id));
  for (const id of userIds.filter(u => !already.has(u))) {
    // eslint-disable-next-line no-await-in-loop
    const theirs = await poloIdsOf(id);
    if (theirs.length && !theirs.some(p => mine.includes(p))) throw new AppError("ERR_NO_PERMISSION", 403);
  }
};

// body: { members: [{ userId, role }] } — replaces the whole team of the polo
export const setMembers = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id);
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  await assertPoloTeam(req, polo.id);
  const list: any[] = Array.isArray(req.body.members) ? req.body.members : [];
  const seen = new Set<string>();
  const rows: { poloId: number; userId: number; role: string }[] = [];
  for (const m of list) {
    const userId = Number(m.userId);
    if (!userId || !(POLO_FUNCTIONS as readonly string[]).includes(m.role)) {
      throw new AppError("ERR_POLO_MEMBER_INVALID", 400);
    }
    const key = `${userId}:${m.role}`;
    if (!seen.has(key)) {
      seen.add(key);
      rows.push({ poloId: polo.id, userId, role: m.role });
    }
  }
  const found = await User.count({ where: { id: rows.map(r => r.userId) } });
  if (found !== new Set(rows.map(r => r.userId)).size) throw new AppError("ERR_NO_USER_FOUND", 404);
  await assertMayJoin(req, polo.id, rows.map(r => r.userId));

  await PoloMember.destroy({ where: { poloId: polo.id } });
  if (rows.length) await PoloMember.bulkCreate(rows as any);
  await syncPoloQueues(polo);
  return res.json(await reload(req, polo.id));
};

// POST /polos/:id/members/:userId  { role }  — puts ONE person in the team of the polo (keeps the rest)
export const addMember = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id);
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  await assertPoloTeam(req, polo.id);
  const userId = Number(req.params.userId);
  const role = req.body.role || "comercial";
  if (!userId || !(POLO_FUNCTIONS as readonly string[]).includes(role)) throw new AppError("ERR_POLO_MEMBER_INVALID", 400);
  if (!(await User.count({ where: { id: userId } }))) throw new AppError("ERR_NO_USER_FOUND", 404);
  await assertMayJoin(req, polo.id, [userId]);
  await PoloMember.findOrCreate({ where: { poloId: polo.id, userId, role }, defaults: { poloId: polo.id, userId, role } as any });
  // the answer goes right away; the queues of the polo are rebuilt in the background (the screen does not wait for them)
  syncPoloQueues(polo).catch(err => logger.warn(`polo ${polo.id} queues: ${err}`));
  return res.json({ ok: true, poloId: polo.id, userId, role });
};

// DELETE /polos/:id/members/:userId?role=  — takes ONE person out of the team (every function, or only the one in ?role)
export const removeMember = async (req: Request, res: Response): Promise<Response> => {
  const polo = await Polo.findByPk(req.params.id);
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  await assertPoloTeam(req, polo.id);
  const userId = Number(req.params.userId);
  if (!userId) throw new AppError("ERR_POLO_MEMBER_INVALID", 400);
  const where: any = { poloId: polo.id, userId };
  if (req.query.role) where.role = String(req.query.role);
  await PoloMember.destroy({ where });
  syncPoloQueues(polo).catch(err => logger.warn(`polo ${polo.id} queues: ${err}`));
  return res.json({ ok: true, poloId: polo.id, userId });
};

// body: { items: [{ code, name, city, state }], dryRun }
export const importPolos = async (req: Request, res: Response): Promise<Response> => {
  const items: any[] = Array.isArray(req.body.items) ? req.body.items.slice(0, 1000) : [];
  const dryRun = Boolean(req.body.dryRun);
  const rows: any[] = [];
  let created = 0;
  let updated = 0;
  for (const [i, it] of items.entries()) {
    const line = i + 1;
    let data;
    try {
      data = clean(it);
    } catch (e) {
      rows.push({ line, status: "error", error: "Nome do polo obrigatório (ou UF inválida)", ...it });
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const existing =
      (data.code && (await Polo.findOne({ where: { code: data.code } }))) ||
      (await Polo.findOne({ where: { name: data.name } }));
    // the coordination updates only the polos it belongs to (a new polo it may create)
    // eslint-disable-next-line no-await-in-loop
    if (existing && !(await canChangePolo(req, existing.id))) {
      rows.push({ line, status: "error", error: "Polo de outra equipe: só a administração ou a coordenação dele altera", ...it });
      continue;
    }
    // a new polo past the limit of the plan (resale, MAX_POLOS) is a line with an error; the others of the file go on
    // eslint-disable-next-line no-await-in-loop
    const planRoom = await installPlanLimit("polos");
    const room = [planLimits().polos, planRoom].filter((n): n is number => typeof n === "number").sort((a, b) => a - b)[0] ?? null;
    // eslint-disable-next-line no-await-in-loop
    if (!existing && room !== null && (await Polo.count()) + (dryRun ? created : 0) >= room) {
      rows.push({ line, status: "error", error: `O plano permite até ${room} polos. Fale com quem fornece o sistema para ampliar.`, ...it });
      continue;
    }
    if (!dryRun) {
      if (existing) {
        // eslint-disable-next-line no-await-in-loop
        await existing.update(data);
        // eslint-disable-next-line no-await-in-loop
        await syncPoloQueues(existing);
      } else {
        // eslint-disable-next-line no-await-in-loop
        await syncPoloQueues(await Polo.create(data as any));
      }
    }
    if (existing) updated += 1;
    else created += 1;
    rows.push({ line, status: existing ? "update" : "new", ...data });
  }
  return res.json({ created, updated, errors: rows.filter(r => r.status === "error").length, rows, dryRun });
};
