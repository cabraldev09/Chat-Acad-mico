import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { atTimeOn, fmtTime, getAppTz } from "../../helpers/AppTime";
import BilletAlertLog from "../../models/BilletAlertLog";
import BilletCollectWindow from "../../models/BilletCollectWindow";
import Polo from "../../models/Polo";
import User from "../../models/User";
import { logger } from "../../utils/logger";
import { approverEmails } from "./Settings";

// ESP-024 part E (PR 3b): the alert of the second factor. The administrator creates a window of collection in the SIAA for a polo, agreed with
// the owner. Near its start, or when the agent says the session fell or the second factor is needed, the approvers (BILLET_APPROVER_EMAILS)
// get a bell notice and an e-mail asking them to approve the access in the authenticator of their phone. The CRM approves nothing for them,
// never asks for or shows a code, and puts no student's data in the notice. At most 3 alerts per window, only from 7h to 21h (company time).
// "session_started" is a statement the CRM does not verify: it only stops the repeated alerts and never changes a slip or a collection.

export const WINDOW_STATUS = ["agendada", "aguardando_aprovacao", "aprovada", "concluida", "adiada", "expirada", "cancelada"] as const;
const OPEN = ["agendada", "aguardando_aprovacao", "aprovada"];
export const EVENTS = ["second_factor_needed", "session_lost", "session_started", "session_alive"] as const;
export type CollectEvent = typeof EVENTS[number];
type AlertKind = "janela_proxima" | "sessao_caiu" | "reenvio";

export const MAX_WINDOW_MIN = 120;
// the alerts go out only from 7h to 21h of the company's time (to be confirmed with the owner): the hours are settings, the default is this
export const ALERT_FROM_HOUR = 7;
export const ALERT_TO_HOUR = 21;
const LOG_KEEP_DAYS = 365;

// ---- the settings (Configurações > Boletos): off until the administrator turns it on
export interface SiaaAlertSettings { enabled: boolean; leadMin: number; waitMin: number; max: number; ttlMin: number; hoursFrom: number; hoursTo: number }
const inRange = (v: unknown, min: number, max: number, def: number): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : def;
};
export const siaaSettings = async (): Promise<SiaaAlertSettings> => ({
  enabled: (await getSetting("billets_siaa_alert_enabled", "false")) === "true",
  leadMin: inRange(await getSetting("billets_siaa_alert_lead_min", "15"), 5, 60, 15),
  waitMin: inRange(await getSetting("billets_siaa_wait_min", "10"), 5, 30, 10),
  max: inRange(await getSetting("billets_siaa_alert_max", "3"), 1, 3, 3),
  ttlMin: inRange(await getSetting("billets_siaa_session_ttl_min", "30"), 10, 120, 30),
  hoursFrom: inRange(await getSetting("billets_siaa_alert_from_hour", String(ALERT_FROM_HOUR)), 0, 23, ALERT_FROM_HOUR),
  hoursTo: inRange(await getSetting("billets_siaa_alert_to_hour", String(ALERT_TO_HOUR)), 1, 24, ALERT_TO_HOUR)
});
export const saveSiaaSettings = async (body: any): Promise<SiaaAlertSettings> => {
  const b = body || {};
  const bad = (key: string, min: number, max: number) => b[key] !== undefined && !(Number.isInteger(Number(b[key])) && Number(b[key]) >= min && Number(b[key]) <= max);
  if (bad("leadMin", 5, 60) || bad("waitMin", 5, 30) || bad("max", 1, 3) || bad("ttlMin", 10, 120) || bad("hoursFrom", 0, 23) || bad("hoursTo", 1, 24) || (b.hoursFrom !== undefined && b.hoursTo !== undefined && Number(b.hoursFrom) >= Number(b.hoursTo)) || (b.enabled !== undefined && typeof b.enabled !== "boolean")) throw new AppError("ERR_BILLET_WINDOW_SETTINGS", 400);
  if (b.enabled !== undefined) await setSetting("billets_siaa_alert_enabled", b.enabled ? "true" : "false");
  if (b.leadMin !== undefined) await setSetting("billets_siaa_alert_lead_min", String(Number(b.leadMin)));
  if (b.waitMin !== undefined) await setSetting("billets_siaa_wait_min", String(Number(b.waitMin)));
  if (b.max !== undefined) await setSetting("billets_siaa_alert_max", String(Number(b.max)));
  if (b.ttlMin !== undefined) await setSetting("billets_siaa_session_ttl_min", String(Number(b.ttlMin)));
  if (b.hoursFrom !== undefined) await setSetting("billets_siaa_alert_from_hour", String(Number(b.hoursFrom)));
  if (b.hoursTo !== undefined) await setSetting("billets_siaa_alert_to_hour", String(Number(b.hoursTo)));
  return siaaSettings();
};

// ---- the text of the alert: the same on the bell and in the e-mail (E.4). Only the request and the warning.
export const alertText = (polo: string, until: string, creator: string): string =>
  `Aprove o acesso ao SIAA no autenticador para a coleta do polo ${polo}, janela até ${until}. Janela criada por ${creator || "administrador"}. Se você não iniciou o acesso ao SIAA agora, não aprove e avise o administrador.`;

// 7h to 21h of the company's time zone (the alert due outside waits for 7h; the limit of 3 is not lost)
export const inAlertHours = (now: Date, from = ALERT_FROM_HOUR, to = ALERT_TO_HOUR): boolean => {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: getAppTz(), hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= from && hour < to;
};

// ---- the windows
const clean = (v: unknown): Date | null => {
  if (v === undefined || v === null || v === "") return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
};
// the administrator may send the day and the hours of the company ("2027-03-10", "10:00", "11:30") or the two instants (ISO)
export const windowTimes = (b: any): { startsAt: Date; endsAt: Date } => {
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  let startsAt = clean(b?.startsAt);
  let endsAt = clean(b?.endsAt);
  if (!startsAt && !endsAt && /^\d{4}-\d{2}-\d{2}$/.test(String(b?.day || "")) && hhmm.test(String(b?.from || "")) && hhmm.test(String(b?.to || ""))) {
    startsAt = atTimeOn(String(b.day), String(b.from));
    endsAt = atTimeOn(String(b.day), String(b.to));
  }
  if (!startsAt || !endsAt) throw new AppError("ERR_BILLET_WINDOW_TIMES", 400);
  return { startsAt, endsAt };
};

export const createWindow = async (poloId: number, body: any, user: { id: number; name: string }, now = new Date()): Promise<BilletCollectWindow> => {
  const polo = Number.isInteger(poloId) && poloId > 0 ? await Polo.findOne({ where: { id: poloId, active: true }, attributes: ["id"] }) : null;
  if (!polo) throw new AppError("ERR_BILLET_POLO", 400);
  const { startsAt, endsAt } = windowTimes(body);
  if (endsAt.getTime() <= startsAt.getTime() || endsAt.getTime() <= now.getTime()) throw new AppError("ERR_BILLET_WINDOW_TIMES", 400);
  if ((endsAt.getTime() - startsAt.getTime()) / 60000 > MAX_WINDOW_MIN) throw new AppError("ERR_BILLET_WINDOW_LONG", 400);
  const clash = await BilletCollectWindow.count({ where: { poloId, status: { [Op.in]: OPEN }, startsAt: { [Op.lt]: endsAt }, endsAt: { [Op.gt]: startsAt } } as any });
  if (clash) throw new AppError("ERR_BILLET_WINDOW_OVERLAP", 409);
  return BilletCollectWindow.create({ poloId, startsAt, endsAt, status: "agendada", createdBy: user.id, createdByName: String(user.name || "").slice(0, 120) } as any);
};

export const cancelWindow = async (w: BilletCollectWindow): Promise<BilletCollectWindow> => {
  if (!OPEN.includes(w.status)) throw new AppError("ERR_BILLET_WINDOW_NOT_OPEN", 409);
  await w.update({ status: "cancelada", pendingKind: null, resend: false } as any);
  return w;
};

// ---- the alert
const approverPeople = async (): Promise<Array<{ n: number; email: string; user: { id: number; name: string } | null }>> => {
  const emails = approverEmails();
  const users = emails.length ? await User.findAll({ attributes: ["id", "name", "email"] }) : [];
  return emails.map((email, i) => {
    const u = users.find(x => String(x.email || "").trim().toLowerCase() === email);
    return { n: i + 1, email, user: u ? { id: u.id, name: u.name } : null };
  });
};

const logLine = (w: BilletCollectWindow, kind: AlertKind, channel: "sino" | "email", recipient: string, result: "entregue" | "falhou" | "sem_conta", outcome: string | null, now: Date) =>
  BilletAlertLog.create({ windowId: w.id, kind, channel, recipient, sentAt: now, result, outcome, createdBy: w.createdBy || null, createdByName: w.createdByName } as any);

const sendAlert = async (w: BilletCollectWindow, kind: AlertKind, round: number, now: Date): Promise<void> => {
  const polo = await Polo.findByPk(w.poloId, { attributes: ["name"] });
  const text = alertText(polo?.name || `nº ${w.poloId}`, fmtTime(w.endsAt), w.createdByName);
  const { notify } = await import("../NotificationServices/Notify");
  const { frontBase } = await import("../MailServices/Notify");
  const { mailConfigured, sendMail } = await import("../MailServices/SendMail");
  const { billetCollectAlertMail } = await import("../MailServices/Templates");
  const { errorCodeOf } = await import("./Batch");
  // the only link of the alert: the configured base (FRONTEND_URL), never the host of a request (S-9)
  const link = `/boletos?janela=${w.id}`;
  let mailFailed = 0;
  for (const p of await approverPeople()) {
    const who = p.user ? `usuário ${p.user.id}` : `aprovador nº ${p.n}`;
    if (p.user) {
      // eslint-disable-next-line no-await-in-loop
      const sent = await notify([p.user.id], { kind: "billet_siaa", title: "Aprove o acesso ao SIAA", body: text, link, level: "urgent", dedupeKey: `billet-siaa/${w.id}/${round}` });
      // eslint-disable-next-line no-await-in-loop
      await logLine(w, kind, "sino", who, sent > 0 ? "entregue" : "falhou", null, now);
    } else {
      // eslint-disable-next-line no-await-in-loop
      await logLine(w, kind, "sino", who, "sem_conta", "sem conta no CRM: só o e-mail", now);
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      if (!(await mailConfigured())) throw new Error("ERR_MAIL_NOT_CONFIGURED");
      // eslint-disable-next-line no-await-in-loop
      await sendMail({ to: p.email, ...billetCollectAlertMail(p.user?.name || "", text, `${frontBase()}${link}`), idempotencyKey: `billet-siaa/${w.id}/${round}/${p.n}` });
      // eslint-disable-next-line no-await-in-loop
      await logLine(w, kind, "email", who, "entregue", null, now);
    } catch (err) {
      mailFailed += 1;
      logger.warn(`billet window ${w.id}: alert mail not sent: ${errorCodeOf(err)}`);
      // eslint-disable-next-line no-await-in-loop
      await logLine(w, kind, "email", who, "falhou", errorCodeOf(err).slice(0, 100), now);
    }
  }
  if (mailFailed) {
    const { adminIds } = await import("../NotificationServices/Notify");
    await notify(await adminIds(), {
      kind: "billet_siaa_mail", level: "warning", title: "Aviso por e-mail não saiu", link,
      body: `O aviso do SIAA da janela nº ${w.id} não saiu por e-mail para ${mailFailed} aprovador(es). O aviso no sino saiu. Confira o e-mail do sistema em Configurações > E-mail.`,
      dedupeKey: `billet-siaa-mail/${w.id}/${round}`
    });
  }
};

// sends the alert that waits, if it may go now (the alerts on, fewer than the limit, from 7h to 21h); the place of the alert is taken in
// the database before it is sent, so two processes never send the same one
const flush = async (w: BilletCollectWindow, cfg: SiaaAlertSettings, now: Date): Promise<void> => {
  const kind = w.pendingKind as AlertKind | null;
  if (!kind) return;
  if (!cfg.enabled || w.alertCount >= cfg.max) {
    await w.update({ pendingKind: null } as any);
    return;
  }
  if (!inAlertHours(now, cfg.hoursFrom, cfg.hoursTo)) return;
  const round = w.alertCount + 1;
  const [taken] = await BilletCollectWindow.update({ pendingKind: null, alertCount: round, lastAlertAt: now, resend: true } as any, { where: { id: w.id, pendingKind: kind, alertCount: w.alertCount } as any });
  if (!taken) return;
  w.set({ pendingKind: null, alertCount: round, lastAlertAt: now, resend: true } as any);
  await sendAlert(w, kind, round, now).catch(err => logger.warn(`billet window ${w.id}: alert not sent: ${(err as Error)?.message || err}`));
};

// ---- the agent (or the administrator) says what happened. The CRM trusts nothing of it but the alert: no slip and no collection changes.
export const applyEvent = async (w: BilletCollectWindow, event: CollectEvent, now = new Date()): Promise<BilletCollectWindow> => {
  const cfg = await siaaSettings();
  if (!OPEN.includes(w.status) || now.getTime() >= new Date(w.endsAt).getTime() || now.getTime() < new Date(w.startsAt).getTime() - cfg.leadMin * 60000) throw new AppError("ERR_BILLET_WINDOW_NOT_OPEN", 409);
  if (event === "session_started") {
    await w.update({ status: "aprovada", resend: false, pendingKind: null, lastSignalAt: now, approvedAt: now } as any);
  } else if (event === "session_alive") {
    if (w.status !== "aprovada") throw new AppError("ERR_BILLET_WINDOW_NOT_OPEN", 409);
    await w.update({ lastSignalAt: now } as any);
  } else {
    // second_factor_needed | session_lost: the access must be approved (again); it counts in the same limit of alerts
    await w.update({ status: "aguardando_aprovacao", pendingKind: "sessao_caiu", resend: true } as any);
    await flush(w, cfg, now);
  }
  return w;
};

// the button "sessão iniciada" of the administrator (while there is no agent): the same as the event
export const markStarted = (w: BilletCollectWindow, now = new Date()): Promise<BilletCollectWindow> => applyEvent(w, "session_started", now);

// ---- the clock (a worker every minute; the tests pass the time)
export const tick = async (now = new Date()): Promise<number> => {
  const cfg = await siaaSettings();
  const open = await BilletCollectWindow.findAll({ where: { status: { [Op.in]: OPEN } } as any, order: [["id", "ASC"]] });
  let changed = 0;
  for (const w of open) {
    const before = `${w.status}|${w.alertCount}|${w.pendingKind || ""}`;
    // eslint-disable-next-line no-await-in-loop
    await step(w, cfg, now);
    if (before !== `${w.status}|${w.alertCount}|${w.pendingKind || ""}`) changed += 1;
  }
  // the record of the alerts is kept 12 months
  await BilletAlertLog.destroy({ where: { sentAt: { [Op.lt]: new Date(now.getTime() - LOG_KEEP_DAYS * 86400000) } } as any });
  return changed;
};

const step = async (w: BilletCollectWindow, cfg: SiaaAlertSettings, now: Date): Promise<void> => {
  const t = now.getTime();
  // the end came: an approved window is finished; one that nobody approved expired (no alert after it)
  if (t >= new Date(w.endsAt).getTime()) {
    await w.update({ status: w.status === "aprovada" ? "concluida" : "expirada", pendingKind: null, resend: false } as any);
    return;
  }
  if (w.status === "agendada" && t >= new Date(w.startsAt).getTime() - cfg.leadMin * 60000) {
    await w.update({ status: "aguardando_aprovacao", pendingKind: "janela_proxima", resend: true } as any);
  }
  // the approval lasts while the signs come: 30 minutes without one and it goes back to waiting, with no new alert
  if (w.status === "aprovada" && w.lastSignalAt && t - new Date(w.lastSignalAt).getTime() >= cfg.ttlMin * 60000) {
    await w.update({ status: "aguardando_aprovacao", resend: false, pendingKind: null } as any);
  }
  if (w.status === "aguardando_aprovacao") {
    if (w.pendingKind) await flush(w, cfg, now);
    else if (w.resend && w.lastAlertAt && t >= new Date(w.lastAlertAt).getTime() + cfg.waitMin * 60000) {
      if (w.alertCount < cfg.max) {
        await w.update({ pendingKind: "reenvio" } as any);
        await flush(w, cfg, now);
      } else {
        await postpone(w);
      }
    }
  }
};

// the wait after the last alert is over and nobody approved: nothing runs, nothing is invented, the administration is told
const postpone = async (w: BilletCollectWindow): Promise<void> => {
  await w.update({ status: "adiada", statusNote: "sem aprovação", pendingKind: null, resend: false } as any);
  const polo = await Polo.findByPk(w.poloId, { attributes: ["name"] });
  const { notify, adminIds } = await import("../NotificationServices/Notify");
  await notify(await adminIds(), {
    kind: "billet_siaa_window", level: "warning", title: "Janela de coleta adiada",
    body: `A janela do polo ${polo?.name || w.poloId} (até ${fmtTime(w.endsAt)}) foi adiada: ninguém aprovou o acesso ao SIAA. Nada foi coletado. Crie uma nova janela para tentar de novo.`,
    link: `/boletos?janela=${w.id}`, dedupeKey: `billet-siaa-window/${w.id}/adiada`
  });
};

// ---- what the screen reads
export const viewOf = async (w: BilletCollectWindow, withLog = false) => {
  const [polo, logs] = await Promise.all([
    Polo.findByPk(w.poloId, { attributes: ["id", "name"] }),
    BilletAlertLog.findAll({ where: { windowId: w.id } as any, order: [["id", "ASC"]], limit: withLog ? 200 : 1000 })
  ]);
  return {
    id: w.id, poloId: w.poloId, polo: polo?.name || null, startsAt: w.startsAt, endsAt: w.endsAt, status: w.status, statusNote: w.statusNote || null,
    createdBy: { id: w.createdBy || null, name: w.createdByName || null },
    alertCount: w.alertCount, lastAlertAt: w.lastAlertAt, approvedAt: w.approvedAt, lastSignalAt: w.lastSignalAt,
    emailFailed: logs.filter(l => l.channel === "email" && l.result === "falhou").length,
    ...(withLog ? { log: logs.map(l => ({ id: l.id, kind: l.kind, channel: l.channel, recipient: l.recipient, sentAt: l.sentAt, result: l.result, outcome: l.outcome, createdBy: { id: l.createdBy || null, name: l.createdByName || null } })) } : {})
  };
};
