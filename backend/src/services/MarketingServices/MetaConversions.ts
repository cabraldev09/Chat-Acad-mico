import { createHash } from "crypto";
import axios from "axios";
import { Op } from "sequelize";

import { getSetting, setSetting } from "../../helpers/AppSettings";
import { getSecretSetting, setSecretSetting } from "../../helpers/SecretSettings";
import { afterCommit } from "../../helpers/TransactionContext";
import { normalizePhone } from "../../helpers/Phone";
import Lead from "../../models/Lead";
import MetaConversionEvent from "../../models/MetaConversionEvent";
import Payment from "../../models/Payment";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";

// The Meta Conversions API for business messaging: when a person who came from a Click-to-WhatsApp ad is enrolled, the Meta is told
// (event "Purchase", with the enrollment fee), and when such a person becomes a lead (event "Lead"). The ads then learn who enrolls.
//
// SWITCHED OFF by default: nothing is queued or sent while the switch (meta_capi_enabled) is off or the dataset id or the token is missing.
// What goes out: the click id of the ad (ctwa_clid) and, only when the person gave consent (Lead.consentAt), the phone and the e-mail as
// SHA-256 of the normalized value, as the Meta asks. Never a name, a CPF or a raw phone. The event_id ("enroll-<lead>", "lead-<lead>") is
// unique in the queue, so the same event is never sent twice; the Meta also deduplicates by it.

export const CAPI_ENABLED = "meta_capi_enabled";
export const CAPI_DATASET = "meta_capi_dataset_id";
export const CAPI_TOKEN = "meta_capi_token";
export const MAX_ATTEMPTS = 6;
// the Meta refuses events older than 7 days
const MAX_AGE_MS = 7 * 86400000;

export type ConversionName = "Purchase" | "Lead";

export const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

// the phone as the Meta wants it before the hash: digits only, with the country code (55 for a Brazilian number without it)
export const metaPhone = (raw?: string | null): string | null => {
  const n = normalizePhone(raw);
  return n && n.length >= 12 && n.length <= 15 ? n : null;
};

// the e-mail before the hash: trimmed and in lower case
export const metaEmail = (raw?: string | null): string | null => {
  const e = String(raw || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
};

export const eventIdFor = (name: ConversionName, leadId: number): string => (name === "Purchase" ? `enroll-${leadId}` : `lead-${leadId}`);

// a wait that grows with each failed attempt: 1 min, 4 min, 16 min, ~1 h, ~4 h, at most 6 h
export const backoffMs = (attempts: number): number => Math.min(6 * 3600000, 60000 * 4 ** Math.max(0, attempts - 1));

export interface ConversionInput {
  eventName: ConversionName;
  eventId: string;
  eventTime: Date;
  ctwaClid: string;
  phone?: string | null;
  email?: string | null;
  consent: boolean;
  value?: number | null;
  wabaId?: string | null;
}

// The event as the Meta reads it (pure). The phone and the e-mail go only with consent, and only hashed.
export const buildConversionEvent = (i: ConversionInput): Record<string, any> => {
  const user: Record<string, any> = { ctwa_clid: i.ctwaClid };
  if (i.wabaId) user.whatsapp_business_account_id = String(i.wabaId);
  if (i.consent) {
    const ph = metaPhone(i.phone);
    const em = metaEmail(i.email);
    if (ph) user.ph = [sha256(ph)];
    if (em) user.em = [sha256(em)];
  }
  const event: Record<string, any> = {
    event_name: i.eventName,
    event_time: Math.floor(i.eventTime.getTime() / 1000),
    event_id: i.eventId,
    action_source: "business_messaging",
    messaging_channel: "whatsapp",
    user_data: user
  };
  if (i.eventName === "Purchase") event.custom_data = { currency: "BRL", value: Math.round(Number(i.value || 0) * 100) / 100 };
  return event;
};

export interface CapiConfig { enabled: boolean; datasetId: string; token: string }

export const readCapiConfig = async (): Promise<CapiConfig> => ({
  enabled: String(await getSetting(CAPI_ENABLED, "false")) === "true",
  datasetId: String(await getSetting(CAPI_DATASET, "")).trim(),
  token: (await getSecretSetting(CAPI_TOKEN, "")).trim()
});

export const capiReady = (c: CapiConfig): boolean => c.enabled && !!c.datasetId && !!c.token;

// the enrollment fee of the lead, in reais: the paid one first, else the latest one proposed (a cancelled charge does not count)
export const enrollmentValue = async (leadId: number): Promise<number> => {
  const rows = await Payment.findAll({ where: { leadId, kind: "matricula" }, order: [["id", "DESC"]], attributes: ["id", "status", "amount", "paidAmount", "paidAt"] });
  const paid = rows.find(p => p.status === "paid" || !!p.paidAt);
  if (paid) return Number(paid.paidAmount || paid.amount || 0);
  const open = rows.find(p => !["cancelled", "canceled", "expired"].includes(String(p.status || "")));
  return open ? Number(open.amount || 0) : 0;
};

// the WhatsApp Business Account of the official number (the Meta asks for it in business messaging events), when there is one
const wabaIdOf = async (): Promise<string | null> => {
  try {
    const { getConfig } = await import("../../channels/types");
    const rows = await Whatsapp.findAll({ where: { channel: "whatsapp_cloud" }, order: [["id", "ASC"]] });
    for (const w of rows) {
      const waba = String(getConfig(w).wabaId || "").trim();
      if (waba) return waba;
    }
  } catch (err) {
    logger.warn(`Meta conversions: WABA not read: ${(err as Error).message}`);
  }
  return null;
};

// Queues the event of a lead (never twice: the event_id is unique). Nothing happens while switched off, or for a lead that did not come
// from a Click-to-WhatsApp ad (without the ctwa_clid the Meta cannot tie the event to an ad). Never throws: the enrollment never fails here.
export const queueConversion = async (eventName: ConversionName, leadId: number): Promise<MetaConversionEvent | null> => {
  try {
    if (!capiReady(await readCapiConfig())) return null;
    const lead = await Lead.findByPk(leadId, { attributes: ["id", "phone", "email", "consentAt", "ctwaClid"] });
    if (!lead || !lead.ctwaClid) return null;
    const eventId = eventIdFor(eventName, lead.id);
    const existing = await MetaConversionEvent.findOne({ where: { eventId } });
    if (existing) return existing;
    const value = eventName === "Purchase" ? await enrollmentValue(lead.id) : null;
    const payload = buildConversionEvent({
      eventName, eventId, eventTime: new Date(), ctwaClid: lead.ctwaClid, phone: lead.phone, email: lead.email, consent: !!lead.consentAt, value, wabaId: await wabaIdOf()
    });
    let row: MetaConversionEvent;
    try {
      row = await MetaConversionEvent.create({ eventId, eventName, leadId: lead.id, payload: JSON.stringify(payload), value, status: "pending", attempts: 0, nextAttemptAt: new Date() } as any);
    } catch (err) {
      // two calls at the same time: the unique event_id keeps one
      if ((err as any)?.name === "SequelizeUniqueConstraintError") return MetaConversionEvent.findOne({ where: { eventId } });
      throw err;
    }
    afterCommit(() => { processMetaConversions().catch(e => logger.warn(`Meta conversions: ${e.message}`)); });
    return row;
  } catch (err) {
    logger.warn(`Meta conversion of lead ${leadId} not queued: ${(err as Error).message}`);
    return null;
  }
};

// the reason the Meta gave, short (it never carries the data of the person: only hashes go out)
const reasonOf = (err: any): string => {
  const meta = err?.response?.data?.error;
  const text = meta ? `${meta.message || "erro"}${meta.code ? ` (código ${meta.code})` : ""}` : err?.response ? `HTTP ${err.response.status}` : String(err?.message || err);
  return text.slice(0, 480);
};

const post = async (cfg: CapiConfig, events: any[], testCode?: string): Promise<void> => {
  const { GRAPH } = await import("../../channels/meta");
  await axios.post(`${GRAPH}/${encodeURIComponent(cfg.datasetId)}/events`, { data: events, ...(testCode ? { test_event_code: testCode } : {}) }, {
    params: { access_token: cfg.token }, timeout: 15000
  });
};

let busy = false;

// sends what is due; a failure waits longer each time and stops after MAX_ATTEMPTS (the screen shows it as failed, with the reason)
export const processMetaConversions = async (): Promise<number> => {
  if (busy) return 0;
  busy = true;
  let sent = 0;
  try {
    const cfg = await readCapiConfig();
    if (!capiReady(cfg)) return 0;
    await MetaConversionEvent.update({ status: "pending", claimedAt: null } as any, { where: { status: "sending", claimedAt: { [Op.lt]: new Date(Date.now() - 120000) } } });
    await MetaConversionEvent.update({ status: "expired", lastError: "Passou de 7 dias sem envio: a Meta não aceita mais." } as any, { where: { status: "pending", createdAt: { [Op.lt]: new Date(Date.now() - MAX_AGE_MS) } } });
    const rows = await MetaConversionEvent.findAll({ where: { status: "pending", nextAttemptAt: { [Op.lte]: new Date() } }, order: [["nextAttemptAt", "ASC"]], limit: 20 });
    for (const row of rows) {
      // eslint-disable-next-line no-await-in-loop
      const [claimed] = await MetaConversionEvent.update({ status: "sending", claimedAt: new Date() } as any, { where: { id: row.id, status: "pending" } });
      if (!claimed) continue;
      const attempts = row.attempts + 1;
      let patch: Record<string, unknown>;
      try {
        // eslint-disable-next-line no-await-in-loop
        await post(cfg, [JSON.parse(row.payload)]);
        patch = { status: "sent", attempts, sentAt: new Date(), claimedAt: null, lastError: null };
        sent += 1;
      } catch (err) {
        patch = { status: attempts >= MAX_ATTEMPTS ? "failed" : "pending", attempts, claimedAt: null, lastError: reasonOf(err), nextAttemptAt: new Date(Date.now() + backoffMs(attempts)) };
      }
      // by id, not by the instance: the claim above changed the row behind it ("sending"), and an instance save would skip the
      // status that looks unchanged to it
      // eslint-disable-next-line no-await-in-loop
      await MetaConversionEvent.update(patch as any, { where: { id: row.id } });
    }
  } finally {
    busy = false;
  }
  return sent;
};

// "Enviar evento de teste": one Purchase with the test code of the Events Manager, sent now (it shows in the "Testar eventos" tab of
// the Meta, never in the reports). It needs the dataset id and the token, not the switch.
export const sendTestEvent = async (testCode: string): Promise<MetaConversionEvent> => {
  const cfg = await readCapiConfig();
  const eventId = `test-${Date.now()}`;
  const payload = buildConversionEvent({ eventName: "Purchase", eventId, eventTime: new Date(), ctwaClid: "TESTE", consent: false, value: 1, wabaId: await wabaIdOf() });
  const row = await MetaConversionEvent.create({ eventId, eventName: "Purchase", leadId: null, payload: JSON.stringify({ ...payload, test_event_code: testCode }), value: 1, test: true, status: "sending", attempts: 1, claimedAt: new Date() } as any);
  try {
    await post(cfg, [payload], testCode);
    row.set({ status: "sent", sentAt: new Date(), claimedAt: null } as any);
  } catch (err) {
    row.set({ status: "failed", claimedAt: null, lastError: reasonOf(err) } as any);
  }
  await row.save();
  return row;
};

export const eventView = (e: MetaConversionEvent) => ({
  id: e.id, eventName: e.eventName, eventId: e.eventId, leadId: e.leadId, test: !!e.test, status: e.status, attempts: e.attempts,
  value: e.value === null || e.value === undefined ? null : Number(e.value), lastError: e.lastError || null, createdAt: e.createdAt, sentAt: e.sentAt || null
});

export const recentEvents = async (): Promise<ReturnType<typeof eventView>[]> =>
  (await MetaConversionEvent.findAll({ order: [["id", "DESC"]], limit: 20 })).map(eventView);

// what the screen shows: never the token, only whether it is saved
export const capiView = async () => {
  const cfg = await readCapiConfig();
  return { enabled: cfg.enabled, datasetId: cfg.datasetId, hasToken: !!cfg.token, token: cfg.token ? "••••••••" : "", ready: capiReady(cfg), events: await recentEvents() };
};

export const saveCapi = async (input: { enabled?: unknown; datasetId?: unknown; token?: unknown }): Promise<void> => {
  if (input.datasetId !== undefined) await setSetting(CAPI_DATASET, String(input.datasetId || "").trim());
  // an empty token keeps the saved one (the screen never receives it back); "remove" is an explicit null
  if (input.token === null) await setSecretSetting(CAPI_TOKEN, "");
  else if (typeof input.token === "string" && input.token.trim() && !input.token.includes("•")) await setSecretSetting(CAPI_TOKEN, input.token.trim());
  if (input.enabled !== undefined) await setSetting(CAPI_ENABLED, input.enabled === true || input.enabled === "true" ? "true" : "false");
};
