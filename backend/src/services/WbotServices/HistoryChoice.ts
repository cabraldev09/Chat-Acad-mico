import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { roleOf } from "../../helpers/Roles";
import PoloMember from "../../models/PoloMember";
import Whatsapp from "../../models/Whatsapp";
import WhatsappHistoryChoice from "../../models/WhatsappHistoryChoice";

// ESP-016 — WHAT A WHATSAPP NUMBER BY QR CODE BRINGS FROM THE PHONE, chosen for each number:
//   "none": only the new messages (nothing old comes in; the default of a number created from now on)
//   "days": the conversations with activity in the last 7, 30 or 90 days (and only those days of each one); 0 = every conversation of the
//           phone ("Todo o histórico"), so the list looks like the phone
// and whether the AI reads what was copied. With no choice registered, nothing old is copied (the new messages come in as always).
// The global switch of Conexões (whatsapp_copy_enabled) stays above everything: off, nothing is copied.
export const HISTORY_DAY_OPTIONS = [0, 30, 90];
// Decision of the owner (04/12): a QR number brings the last 30 days by itself on connecting, with no question; a number with no choice
// follows this default and no period shorter than it is offered (a number that had 7 days copies 30).
export const DEFAULT_HISTORY_DAYS = 30;
const effectiveDays = (days: number): number => (days > 0 && days < DEFAULT_HISTORY_DAYS ? DEFAULT_HISTORY_DAYS : days);
export type HistoryMode = "none" | "days";
export interface HistoryChoice { mode: HistoryMode; days: number | null; aiReading: boolean }
export type ChoiceOrigin = "conectar" | "trazer" | "alterar";

// what the screen sent, checked (pure: tested alone)
export const parseChoice = (body: any): HistoryChoice => {
  const mode = String(body?.mode || "");
  if (mode === "none") return { mode: "none", days: null, aiReading: false };
  if (mode !== "days") throw new AppError("ERR_HISTORY_CHOICE_INVALID", 400);
  const days = Number(body?.days);
  if (!HISTORY_DAY_OPTIONS.includes(days)) throw new AppError("ERR_HISTORY_CHOICE_INVALID", 400);
  return { mode: "days", days, aiReading: body?.aiReading === true || body?.aiReading === "true" };
};

// how many days back the copy of this number goes; null = nothing old is copied (no choice, or "only new messages") (pure)
export const copyWindowOf = (connection: { historyMode?: string | null; historyDays?: number | null }): number | null => {
  if (connection.historyMode === "none") return null;
  if (connection.historyMode !== "days") return DEFAULT_HISTORY_DAYS;
  const days = Number(connection.historyDays);
  return Number.isFinite(days) && days >= 0 ? effectiveDays(Math.floor(days)) : null;
};

// The copy on connecting runs by itself when the number was never copied, or when its last copy covered fewer days than the window now
// asks for (a number that had 7 days, or that moved to the whole history). A copy erased by the management keeps no report and does not come
// back by itself. (pure)
export const shouldAutoCopy = (connection: { historyMode?: string | null; historyDays?: number | null; historyImportedAt?: Date | string | null; historyReport?: string | null }): boolean => {
  const window = copyWindowOf(connection);
  if (window === null) return false;
  if (!connection.historyImportedAt) return true;
  let covered: number | null = null;
  try { const r = connection.historyReport ? JSON.parse(connection.historyReport) : null; covered = r && Number.isFinite(Number(r.days)) ? Number(r.days) : null; } catch (e) { covered = null; }
  if (covered === null) return false;
  if (covered === 0) return false;
  return window === 0 || covered < window;
};

export const choiceOf = (connection: Whatsapp): HistoryChoice | null =>
  connection.historyMode === "none" || connection.historyMode === "days"
    ? { mode: connection.historyMode as HistoryMode, days: connection.historyMode === "days" ? connection.historyDays ?? null : null, aiReading: !!connection.historyAiReading }
    : null;

// Who decides. The FIRST choice of a number: the person who owns it (it is their phone) or the management. CHANGING a choice already made:
// only the administration, or the coordination of the polo of the owner of the number (a number with no owner is the administration's).
export const mayChooseHistory = async (user: { id: number | string; role?: string; profile?: string }, connection: Whatsapp): Promise<boolean> => {
  const role = roleOf(user as any);
  const me = Number(user.id);
  if (role === "admin") return true;
  const first = !connection.historyMode;
  if (first && connection.ownerId && Number(connection.ownerId) === me) return true;
  if (role !== "coordenacao" || !connection.ownerId) return false;
  if (Number(connection.ownerId) === me) return true;
  const mine = (await PoloMember.findAll({ where: { userId: me }, attributes: ["poloId"] })).map(m => m.poloId);
  if (!mine.length) return false;
  return (await PoloMember.count({ where: { userId: Number(connection.ownerId), poloId: { [Op.in]: mine } } as any })) > 0;
};

// saves the choice of the number and its audit line (who, when, what)
export const saveChoice = async (connection: Whatsapp, choice: HistoryChoice, userId: number | null, origin: ChoiceOrigin): Promise<Whatsapp> => {
  await connection.update({
    historyMode: choice.mode,
    historyDays: choice.mode === "days" ? choice.days : null,
    historyAiReading: choice.mode === "days" ? choice.aiReading : false,
    historyChoiceBy: userId,
    historyChoiceAt: new Date()
  } as any);
  await WhatsappHistoryChoice.create({ whatsappId: connection.id, userId, mode: choice.mode, days: choice.mode === "days" ? choice.days : null, aiReading: choice.mode === "days" ? choice.aiReading : false, origin } as any);
  return connection;
};

// "Últimos 30 dias, a IA lê" / "Só mensagens novas" / "Últimos 30 dias (padrão), sem leitura da IA"
export const choiceText = (connection: { historyMode?: string | null; historyDays?: number | null; historyAiReading?: boolean | null }): string => {
  if (connection.historyMode === "none") return "Só mensagens novas";
  if (connection.historyMode !== "days") return `Últimos ${DEFAULT_HISTORY_DAYS} dias (padrão), sem leitura da IA`;
  const days = effectiveDays(Number(connection.historyDays) || 0);
  return `${days ? `Últimos ${days} dias` : "Todo o histórico"}, ${connection.historyAiReading ? "a IA lê" : "sem leitura da IA"}`;
};
