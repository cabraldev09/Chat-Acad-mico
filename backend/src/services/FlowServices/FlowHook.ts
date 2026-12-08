import crypto from "crypto";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { normalizeEmail, normalizePhone } from "../../helpers/Phone";
import { getPublicUrl } from "../../helpers/PublicUrl";
import AutomationTrigger from "../../models/AutomationTrigger";
import ChatFlow from "../../models/ChatFlow";
import ChatFlowRun from "../../models/ChatFlowRun";
import Contact from "../../models/Contact";
import { noteAutomation } from "../AutomationServices/AutomationTrace";
import { insideServiceWindow } from "../ChannelServices/CloudWindow";
import { resolveLeadTarget, upsertLead } from "../CrmServices/LeadCore";
import { legalBasisOf, recordImportLegalBasis } from "../CrmServices/LeadImport";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import { parseGraph } from "./Graph";
import { firstBlockSendsText } from "./ManualRun";
import { startFlowForTicket } from "./Runner";

// "Webhook recebido": another system (a form, a landing page, a spreadsheet) posts a person to a secret address of the trigger and the
// automation starts on that person's conversation.
// - the address carries a random secret; only its SHA-256 is kept (AutomationTriggers.hookTokenHash), it is shown once when made and
//   "Gerar novo endereço" replaces it (the old one stops working);
// - the body is JSON (up to 64 KB, app.ts) with the phone (phone, telefone or whatsapp) and optionally name, email, the legal basis
//   (baseLegal: "consentimento" or "legitimo_interesse", as in the import of leads) and any other fields, which the automation reads as
//   {{webhook.<campo>}};
// - the lead is created or enriched as the API does (CrmServices/LeadCore.upsertLead). With no legal basis in the body and no consent
//   recorded before, the lead is created but no message goes out (LGPD); who asked to leave never receives anything.

export const HOOK_EVENT = "webhook.received";
const MAX_VARS = 50;
const MAX_VALUE = 500;
const MAX_DEPTH = 3;

export const newHookToken = (): string => crypto.randomBytes(24).toString("base64url");
export const hashHookToken = (token: string): string => crypto.createHash("sha256").update(String(token)).digest("hex");
export const isHookToken = (token: string): boolean => /^[A-Za-z0-9_-]{32,100}$/.test(String(token || ""));
// constant-time comparison of the hash kept with the hash of what came
export const hookTokenMatches = (storedHash: string | null | undefined, token: string): boolean => {
  if (!storedHash || !/^[0-9a-f]{64}$/.test(storedHash)) return false;
  const a = Buffer.from(storedHash, "hex");
  const b = Buffer.from(hashHookToken(token), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
export const hookUrl = (token: string): string => `${getPublicUrl()}/public/flow-hooks/${token}`;

// the fields of the body as variables of the run: {{webhook.nome}}, {{webhook.endereco.cidade}} (lists joined, text cut, at most 50)
export const hookVars = (payload: any): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (value: any, path: string, depth: number) => {
    if (Object.keys(out).length >= MAX_VARS || value === undefined || value === null) return;
    if (Array.isArray(value)) {
      const flat = value.filter(v => v !== null && typeof v !== "object").map(v => String(v));
      out[path] = flat.join(", ").slice(0, MAX_VALUE);
      return;
    }
    if (typeof value === "object") {
      if (depth >= MAX_DEPTH) return;
      Object.entries(value).forEach(([k, v]) => {
        const key = String(k).replace(/[^\w]/g, "_").slice(0, 40);
        if (key) walk(v, `${path}.${key}`, depth + 1);
      });
      return;
    }
    out[path] = String(value).slice(0, MAX_VALUE);
  };
  if (payload && typeof payload === "object" && !Array.isArray(payload)) walk(payload, "webhook", 0);
  return out;
};

const pick = (b: any, keys: string[]): string => {
  const k = keys.find(x => b[x] !== undefined && b[x] !== null && String(b[x]).trim());
  return k ? String(b[k]).trim() : "";
};

export interface HookResult {
  ok: true;
  started: boolean;
  reason?: "sem_base_legal" | "pediu_para_sair" | "fora_da_janela" | "automacao_em_andamento" | "nao_iniciada";
}

export const receiveHook = async (token: string, payload: any): Promise<HookResult> => {
  if (!isHookToken(token)) throw new AppError("ERR_NOT_FOUND", 404);
  const trigger = await AutomationTrigger.findOne({ where: { event: HOOK_EVENT, hookTokenHash: hashHookToken(token) } as any });
  if (!trigger || !trigger.active || !hookTokenMatches(trigger.hookTokenHash, token)) throw new AppError("ERR_NOT_FOUND", 404);
  const flow = trigger.flowId ? await ChatFlow.findByPk(trigger.flowId) : null;
  if (!flow || flow.status !== "published" || flow.kind === "agent") throw new AppError("ERR_FLOW_HOOK_INACTIVE", 409);

  const b = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  const phone = normalizePhone(pick(b, ["phone", "telefone", "whatsapp", "celular"]));
  if (!phone) throw new AppError("ERR_FLOW_HOOK_PHONE", 422);
  const basis = legalBasisOf(pick(b, ["baseLegal", "base_legal"]));
  const name = pick(b, ["name", "nome"]).slice(0, 120);
  const email = normalizeEmail(pick(b, ["email", "e-mail"])) || undefined;

  const { lead } = await upsertLead({ name, phone, email, source: "Webhook" } as any);
  if (basis) await recordImportLegalBasis(lead as any, basis, null);
  if (typeof (lead as any).reload === "function") await (lead as any).reload();

  const done = async (started: boolean, reason?: HookResult["reason"]): Promise<HookResult> => {
    if (started) await trigger.update({ runCount: (trigger.runCount || 0) + 1, lastRunAt: new Date() } as any);
    return reason ? { ok: true, started, reason } : { ok: true, started };
  };

  const known = lead.contactId ? await Contact.findByPk(lead.contactId) : null;
  if (known?.optOut) return done(false, "pediu_para_sair");
  // no message without a legal basis: the one of this body, or a consent the person gave before
  if (!known?.consentAt) return done(false, "sem_base_legal");

  // the connection of the automation when it has one, else the institution's number of the lead's history
  const { contact, whatsapp } = await resolveLeadTarget(lead as any, 0, flow.whatsappId || null, { commercial: true });
  if (contact.optOut) return done(false, "pediu_para_sair");
  if (whatsapp.channel === "whatsapp_cloud" && firstBlockSendsText(parseGraph(flow.published)) && !(await insideServiceWindow(contact.id, whatsapp.id))) {
    return done(false, "fora_da_janela");
  }
  const ticket = await FindOrCreateTicketService(contact, whatsapp.id, 0);
  if (await ChatFlowRun.findOne({ where: { ticketId: ticket.id, status: { [Op.in]: ["waiting", "delayed"] } } as any, attributes: ["id"] })) {
    return done(false, "automacao_em_andamento");
  }
  const started = await startFlowForTicket(flow.id, ticket.id, null, hookVars(b));
  if (started) noteAutomation(ticket.id, `a automação "${flow.name}" (nº ${flow.id}) começou pelo webhook do gatilho nº ${trigger.id}`);
  return done(started, started ? undefined : "nao_iniciada");
};
