import crypto from "crypto";
import { col, fn, where } from "sequelize";

import AppError from "../../errors/AppError";
import { isEmail } from "../../helpers/Email";
import { roleOf } from "../../helpers/Roles";
import Polo from "../../models/Polo";
import PoloMember from "../../models/PoloMember";
import User from "../../models/User";
import { poloIdsOf } from "../../middleware/scope";
import { createLink } from "../AuthServices/PasswordResetService";
import { assertApproverAccount, isApproverEmail } from "../BilletServices/Settings";
import { mailConfigured, sendMail } from "../MailServices/SendMail";
import { frontBase } from "../MailServices/Notify";
import { staffInviteMail } from "../MailServices/Templates";
import syncPoloQueues from "../PoloServices/SyncPoloQueues";
import CreateUserService from "./CreateUserService";
import { logger } from "../../utils/logger";

// The invite of a person of the team (setup assistant, Equipe): the account is created without a password anyone knows, and the person
// creates it by a single-use link that expires (the flow of "Esqueci minha senha", purpose "invite"). The link goes by e-mail when the
// e-mail is set up; the administrator always gets it on the screen too, to send it another way (a new installation has no e-mail yet).
export const INVITE_DAYS = 7;
export const INVITE_ROLES = ["admin", "coordenacao", "consultor", "tutor", "academico", "relacionamento"] as const;
export const ROLE_LABEL: Record<string, string> = { admin: "Administrador", coordenacao: "Coordenação", consultor: "Consultor", tutor: "Tutor", academico: "Acadêmico", relacionamento: "Relacionamento" };
// the function of the person in the team of the polo (PoloMember.role)
const POLO_FUNCTION: Record<string, string> = { coordenacao: "coordenacao", consultor: "comercial", tutor: "tutoria", academico: "tutoria", relacionamento: "tutoria" };

export interface InviteInput { name?: unknown; email?: unknown; role?: unknown; poloId?: unknown }
export interface InviteResult { userId: number; name: string; email: string; role: string; poloId: number | null; link?: string; expiresAt: Date; mailed: boolean }

const caller = (u: any) => ({ id: Number(u.id), role: roleOf(u || {}) });

// Who may invite whom: the administrator, anyone into any polo (or none); the coordination, only people who are not of the management, and
// only into one of its own polos (the cut by polo of the team: the coordination never places a person in another polo).
export const assertMayInvite = async (by: { id: number; role: string }, role: string, poloId: number | null): Promise<void> => {
  if (by.role === "admin") return;
  if (by.role !== "coordenacao") throw new AppError("ERR_NO_PERMISSION", 403);
  if (role === "admin" || role === "coordenacao") throw new AppError("ERR_NO_PERMISSION", 403);
  if (!poloId) throw new AppError("ERR_INVITE_POLO_REQUIRED", 400);
  if (!(await poloIdsOf(by.id)).includes(poloId)) throw new AppError("ERR_NO_PERMISSION", 403);
};

const cleanInput = async (b: InviteInput): Promise<{ name: string; email: string; role: string; poloId: number | null }> => {
  const name = String(b.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 120);
  const role = String(b.role ?? "").trim();
  if (name.length < 2) throw new AppError("ERR_USER_NAME_SHORT", 400);
  if (!isEmail(email)) throw new AppError("ERR_INVALID_EMAIL", 400);
  if (!(INVITE_ROLES as readonly string[]).includes(role)) throw new AppError("ERR_INVALID_ROLE", 400);
  const poloId = b.poloId === undefined || b.poloId === null || b.poloId === "" ? null : Number(b.poloId);
  if (poloId !== null && !(Number.isInteger(poloId) && poloId > 0 && (await Polo.count({ where: { id: poloId } })))) throw new AppError("ERR_NO_POLO_FOUND", 404);
  if (await User.findOne({ where: where(fn("LOWER", col("email")), email), attributes: ["id"] })) throw new AppError("ERR_USER_EMAIL_EXISTS", 409);
  return { name, email, role, poloId };
};

// The link creates the password of the account: it goes back on the screen only to the administrator. An invite of the coordination goes
// only by e-mail (so it needs the e-mail of the system set up); the administrator can always send a new link another way.
const assertCanDeliver = async (by: { role: string }): Promise<void> => {
  if (by.role !== "admin" && !(await mailConfigured().catch(() => false))) throw new AppError("ERR_MAIL_NOT_CONFIGURED", 400);
};
const shown = (by: { role: string }, sent: { link: string; expiresAt: Date; mailed: boolean }, email: string): { link?: string; expiresAt: Date; mailed: boolean } =>
  by.role === "admin" && !isApproverEmail(email) ? sent : { expiresAt: sent.expiresAt, mailed: sent.mailed };

// ESP-021 (G-01): the account of an approver of the slips is invited only by an approver, and its link never shows on a screen (only by
// e-mail, to that address): an administrator who got it would take the account and approve its own batch
const assertApproverInvite = async (by: { id: number }, email: string): Promise<void> => {
  if (!isApproverEmail(email)) return;
  const actor = await User.findByPk(by.id, { attributes: ["email"] });
  assertApproverAccount(email, actor?.email || "");
  if (!(await mailConfigured().catch(() => false))) throw new AppError("ERR_MAIL_NOT_CONFIGURED", 400);
};

const sendInvite = async (user: { id: number; name: string; email: string }, role: string, ip: string): Promise<{ link: string; expiresAt: Date; mailed: boolean }> => {
  const { token, expiresAt } = await createLink(user.id, "invite", INVITE_DAYS * 24 * 60, ip);
  const link = `${frontBase()}/redefinir-senha/${token}`;
  let mailed = false;
  if (await mailConfigured().catch(() => false)) {
    mailed = true;
    sendMail({ to: user.email, ...staffInviteMail(user.name, ROLE_LABEL[role] || "Equipe", link, INVITE_DAYS), idempotencyKey: `staff-invite/${crypto.createHash("sha256").update(token).digest("hex")}` })
      .catch(err => logger.warn(`invite mail not sent: ${(err as Error).message}`));
  }
  return { link, expiresAt, mailed };
};

export const inviteStaff = async (by: any, body: InviteInput, ip = ""): Promise<InviteResult> => {
  const input = await cleanInput(body);
  const who = caller(by);
  await assertMayInvite(who, input.role, input.poloId);
  await assertCanDeliver(who);
  await assertApproverInvite(who, input.email);
  // nobody knows this password: the person creates the first one by the link
  const actor = await User.findByPk(who.id, { attributes: ["email"] });
  const user = await CreateUserService({ name: input.name, email: input.email, password: crypto.randomBytes(24).toString("base64url"), role: input.role, profile: input.role === "admin" ? "admin" : "user", actorEmail: actor?.email || "", invited: true });
  if (input.poloId && POLO_FUNCTION[input.role]) {
    await PoloMember.findOrCreate({ where: { poloId: input.poloId, userId: user.id, role: POLO_FUNCTION[input.role] }, defaults: { poloId: input.poloId, userId: user.id, role: POLO_FUNCTION[input.role] } as any });
    const polo = await Polo.findByPk(input.poloId);
    if (polo) syncPoloQueues(polo).catch(err => logger.warn(`polo ${polo.id} queues: ${err}`));
  }
  const sent = await sendInvite({ id: user.id, name: input.name, email: input.email }, input.role, ip);
  return { userId: user.id, name: input.name, email: input.email, role: input.role, poloId: input.poloId, ...shown(who, sent, input.email) };
};

// An invite is still open when the person never created a password: every link the person ever had was an invite, and the latest one
// was never used (it may have expired). A new link replaces only the old one; it never replaces the password of an active person
// (the link creates a password with no notice, so it would take the account).
export const inviteIsPending = async (userId: number): Promise<boolean> => {
  const { default: PasswordReset } = await import("../../models/PasswordReset");
  const rows = await PasswordReset.findAll({ where: { userId }, attributes: ["purpose", "usedAt", "id"], order: [["id", "DESC"]] });
  return rows.length > 0 && rows.every(r => r.purpose === "invite") && !rows[0].usedAt;
};

// a new link for someone invited who has not created the password yet (the old link stops working)
export const resendInvite = async (by: any, userId: number, ip = ""): Promise<InviteResult> => {
  const user = await User.findByPk(userId);
  if (!user) throw new AppError("ERR_NO_USER_FOUND", 404);
  const role = roleOf(user);
  const who = caller(by);
  // a person can be in more than one polo: the coordination may resend when any of them is one of its own
  const polos = await poloIdsOf(user.id);
  const own = who.role === "coordenacao" ? await poloIdsOf(who.id) : [];
  const poloId = polos.find(p => own.includes(p)) ?? polos[0] ?? null;
  await assertMayInvite(who, role, poloId);
  if (user.lastSeenAt || !(await inviteIsPending(user.id))) throw new AppError("ERR_INVITE_NOT_PENDING", 409);
  await assertCanDeliver(who);
  await assertApproverInvite(who, user.email);
  const sent = await sendInvite({ id: user.id, name: user.name, email: user.email }, role, ip);
  return { userId: user.id, name: user.name, email: user.email, role, poloId, ...shown(who, sent, user.email) };
};

// who was invited and has not created the password yet (an open invite link exists and was never used)
export const pendingInvites = async (): Promise<number[]> => {
  const { default: PasswordReset } = await import("../../models/PasswordReset");
  const rows = await PasswordReset.findAll({ where: { purpose: "invite", usedAt: null } as any, attributes: ["userId"] });
  return [...new Set(rows.map(r => r.userId))];
};

// The screen Usuários (administration and coordination): the roles and the polos the person may invite into, and who still has an open
// invite (to resend it), cut like the invite itself: the coordination sees only people of its own polos who are not of the management.
// No link and no personal data here: the list gives the ids (the screen already shows the people) and when each invite ends.
export interface InviteOptions { roles: string[]; polos: Array<{ id: number; name: string }>; mailReady: boolean; pending: Array<{ userId: number; expiresAt: Date; expired: boolean }> }
export const inviteOptions = async (by: any): Promise<InviteOptions> => {
  const who = caller(by);
  if (who.role !== "admin" && who.role !== "coordenacao") throw new AppError("ERR_NO_PERMISSION", 403);
  const roles = INVITE_ROLES.filter(r => who.role === "admin" || (r !== "admin" && r !== "coordenacao"));
  const own = who.role === "admin" ? null : await poloIdsOf(who.id);
  const polos = (await Polo.findAll({ where: own ? { id: own } : {}, attributes: ["id", "name"], order: [["name", "ASC"]] } as any)).map(p => ({ id: p.id, name: p.name }));
  const { default: PasswordReset } = await import("../../models/PasswordReset");
  const pending: InviteOptions["pending"] = [];
  for (const userId of await pendingInvites()) {
    // eslint-disable-next-line no-await-in-loop
    const user = await User.findByPk(userId, { attributes: ["id", "role", "profile", "lastSeenAt"] });
    // eslint-disable-next-line no-await-in-loop
    if (!user || user.lastSeenAt || !(await inviteIsPending(userId))) continue;
    if (own) {
      const role = roleOf(user);
      if (role === "admin" || role === "coordenacao") continue;
      // eslint-disable-next-line no-await-in-loop
      if (!(await poloIdsOf(userId)).some(p => own.includes(p))) continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const last = await PasswordReset.findOne({ where: { userId, purpose: "invite", usedAt: null } as any, order: [["id", "DESC"]], attributes: ["expiresAt"] });
    if (!last) continue;
    pending.push({ userId, expiresAt: last.expiresAt, expired: new Date(last.expiresAt).getTime() < Date.now() });
  }
  return { roles, polos, mailReady: await mailConfigured().catch(() => false), pending };
};
