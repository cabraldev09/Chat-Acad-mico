import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import { getSetting } from "../../helpers/AppSettings";
import { dayBounds, getAppTz } from "../../helpers/AppTime";
import { arrivedSql, liveSql } from "../../helpers/LeadOrigin";
import { portable } from "../../helpers/sqlDialect";
import { CRM_OPTIONS } from "../CrmServices/crmOptions";
import { AnalyticsInstitutionScope, analyticsInstitutionScope, inInstitutionSql, institutionReplacements } from "../AnalyticsServices/InstitutionScope";

// COST PER ENROLLMENT by polo, channel and campaign (Estatísticas > Captação, admin and coordination).
//  - Enrollments: the confirmed ones of the period, the rule of Estatísticas and Metas (#280): Leads.wonAt (the "Matriculado" column is only
//    reached by confirming the enrollment) plus each extra course (LeadEnrollments.enrolledAt), never a lead of the history.
//  - New leads: by the time they arrived (helpers/LeadOrigin), without the imported portfolio.
//  - Ad spend: entered by hand per month (MarketingSpends). A spend without a polo is split among the polos by the share of the new leads of
//    that campaign (else of that channel) in that month; with no such lead it stays in "Sem polo".
//  - System costs: the Meta messages (OutboundDeliveries) of the conversations of the leads and the AI (AiUsage) of the leads, in US$ times
//    the rate of Configurações (outbound_usd_brl).
//  - "Universidade" (?institutionId=, the middleware analyticsInstitution): only the leads of that university, the spend recorded for it and
//    the official numbers of it; what has no university of its own counts for the university of the history, as in Estatísticas.
// The math is in pure functions (tested in tests/channels/cost-per-enrollment.test.ts); the queries only read the rows.

// Where the money goes. Leads that arrive by WhatsApp do not say which ad brought them unless it is a Click-to-WhatsApp ad, so the spending
// is recorded by advertising channel; the "sources" are the lead origins each channel is followed by.
export const MARKETING_CHANNELS: Array<{ name: string; sources: string[]; hint: string }> = [
  { name: "Meta Ads (Instagram e Facebook)", sources: ["Instagram", "Facebook", "Anúncio no WhatsApp"], hint: "Anúncios no Instagram, no Facebook e para o WhatsApp" },
  { name: "Google Ads", sources: ["Google"], hint: "Anúncios de busca e de rede do Google" },
  { name: "TikTok Ads", sources: [], hint: "Anúncios no TikTok" },
  { name: "Eventos e feiras", sources: ["Evento / feira"], hint: "Estande, patrocínio, visitas a escolas" },
  { name: "Panfletos e outdoor", sources: [], hint: "Material impresso, faixas, outdoor" },
  { name: "Rádio e TV", sources: [], hint: "Veiculação em rádio, TV e carro de som" },
  { name: "Influenciadores e parcerias", sources: [], hint: "Divulgação paga por parceiros" },
  { name: "Brindes e materiais", sources: [], hint: "Camisetas, canetas, kits" },
  { name: "Outros", sources: [], hint: "O que não cabe nos demais" }
];

// the lead origins a channel is followed by (a channel named like a lead origin, as older entries were recorded, follows that origin)
export const sourcesOfChannel = (channel: string): string[] => {
  const known = MARKETING_CHANNELS.find(c => c.name === channel);
  if (known) return known.sources;
  return CRM_OPTIONS.sources.includes(channel) && channel !== "WhatsApp" && channel !== "Outro" ? [channel] : [];
};
// the channel of a lead origin: the advertising channel that follows it, else the origin itself ("WhatsApp", "Indicação"...)
export const channelOfSource = (source: string | null | undefined): string => {
  const s = String(source || "").trim() || "Outro";
  return MARKETING_CHANNELS.find(c => c.sources.includes(s))?.name || s;
};

export const NO_POLO = "Sem polo";

export interface CpeLead { id: number; poloId: number | null; source: string; campaign: string | null; month: string; inPeriod: boolean }
export interface CpeEnrollment { leadId: number; poloId: number | null; source: string; campaign: string | null }
export interface CpeSpend { id: number; month: string; source: string; campaign: string | null; poloId: number | null; amount: number }
export interface CpePiece { poloId: number | null; channel: string; campaign: string | null; amount: number }
export interface CpeCost { leadId: number; poloId: number | null; source: string; campaign: string | null; brl: number }

const cents = (v: number): number => Math.round(Number(v || 0) * 100);
const reais = (c: number): number => Math.round(c) / 100;

// Splits an amount (in cents) by weights, exactly: the largest remainders take the cents left, so the parts always add up to the amount.
export const splitCents = (amount: number, weights: Array<[string, number]>): Array<[string, number]> => {
  const total = weights.reduce((t, [, w]) => t + w, 0);
  if (!total || amount <= 0) return [];
  const raw = weights.map(([k, w]) => ({ k, exact: (amount * w) / total }));
  const parts = raw.map(r => ({ k: r.k, n: Math.floor(r.exact), rest: r.exact - Math.floor(r.exact) }));
  let left = amount - parts.reduce((t, p) => t + p.n, 0);
  [...parts].sort((a, b) => b.rest - a.rest || a.k.localeCompare(b.k)).forEach(p => { if (left > 0) { p.n += 1; left -= 1; } });
  return parts.filter(p => p.n > 0).map(p => [p.k, p.n]);
};

const poloKey = (id: number | null): string => (id === null || id === undefined ? "none" : String(id));
const poloOfKey = (k: string): number | null => (k === "none" ? null : Number(k));

// One spend entry in pieces by polo. With a polo, all of it is that polo's. Without one: by the new leads of its campaign in its month,
// else of its channel; with no lead at all it stays in "Sem polo" (a lead without a polo also counts for "Sem polo").
export const splitSpend = (spend: CpeSpend, leads: CpeLead[]): CpePiece[] => {
  const base = { channel: spend.source, campaign: spend.campaign || null };
  const amount = cents(spend.amount);
  if (amount <= 0) return [];
  if (spend.poloId) return [{ ...base, poloId: spend.poloId, amount: reais(amount) }];
  const ofMonth = leads.filter(l => l.month === spend.month);
  const sources = sourcesOfChannel(spend.source);
  const byCampaign = spend.campaign ? ofMonth.filter(l => l.campaign === spend.campaign) : [];
  const pool = byCampaign.length ? byCampaign : ofMonth.filter(l => sources.includes(l.source));
  if (!pool.length) return [{ ...base, poloId: null, amount: reais(amount) }];
  const weights = new Map<string, number>();
  pool.forEach(l => weights.set(poloKey(l.poloId), (weights.get(poloKey(l.poloId)) || 0) + 1));
  return splitCents(amount, [...weights.entries()]).map(([k, n]) => ({ ...base, poloId: poloOfKey(k), amount: reais(n) }));
};

export interface CpeRow {
  key: string;
  name: string;
  leads: number;
  enrollments: number;
  conversion: number | null;
  adSpend: number;
  costPerLead: number | null;
  costPerEnrollment: number | null;
  systemCost: number;
  totalCost: number;
  totalCostPerEnrollment: number | null;
}

const ratio = (a: number, b: number): number | null => (a > 0 && b > 0 ? Math.round((a / b) * 100) / 100 : null);

// a line of the table: no enrollment shows no cost per enrollment (it would be infinite), no spend shows no cost per lead
export const rowOf = (key: string, name: string, leads: number, enrollments: number, adSpendCents: number, systemCents: number): CpeRow => {
  const adSpend = reais(adSpendCents);
  const systemCost = reais(systemCents);
  const totalCost = reais(adSpendCents + systemCents);
  return {
    key,
    name,
    leads,
    enrollments,
    conversion: leads > 0 ? Math.round((Math.min(enrollments, leads) / leads) * 1000) / 10 : null,
    adSpend,
    costPerLead: ratio(adSpend, leads),
    costPerEnrollment: ratio(adSpend, enrollments),
    systemCost,
    totalCost,
    totalCostPerEnrollment: ratio(totalCost, enrollments)
  };
};

export interface CpeInput { leads: CpeLead[]; enrollments: CpeEnrollment[]; spends: CpeSpend[]; costs: CpeCost[]; polos: Array<{ id: number; name: string }>; onlyPolos?: number[] | null }
export interface CpeResult { total: CpeRow; byPolo: CpeRow[]; byChannel: CpeRow[]; byCampaign: CpeRow[]; spent: number }

// Everything grouped by polo, channel and campaign. `onlyPolos` (the coordination): only what belongs to those polos, after the split
// (the split is made with every polo, so a polo's share is the same for the administration and for its coordination).
export const computeCostPerEnrollment = (input: CpeInput): CpeResult => {
  const allowed = (poloId: number | null): boolean => !input.onlyPolos || (poloId !== null && input.onlyPolos.includes(poloId));
  const pieces = input.spends.flatMap(s => splitSpend(s, input.leads)).filter(p => allowed(p.poloId));
  const leads = input.leads.filter(l => l.inPeriod && allowed(l.poloId));
  const enrollments = input.enrollments.filter(e => allowed(e.poloId));
  const costs = input.costs.filter(c => allowed(c.poloId));
  const poloName = (k: string): string => (k === "none" ? NO_POLO : input.polos.find(p => String(p.id) === k)?.name || `Polo ${k}`);

  const group = (
    keyOfLead: (x: { poloId: number | null; source: string; campaign: string | null }) => string | null,
    keyOfPiece: (p: CpePiece) => string | null,
    nameOf: (k: string) => string
  ): CpeRow[] => {
    const acc = new Map<string, { leads: number; enrollments: number; spend: number; system: number }>();
    const at = (k: string) => {
      if (!acc.has(k)) acc.set(k, { leads: 0, enrollments: 0, spend: 0, system: 0 });
      return acc.get(k)!;
    };
    leads.forEach(l => { const k = keyOfLead(l); if (k !== null) at(k).leads += 1; });
    enrollments.forEach(e => { const k = keyOfLead(e); if (k !== null) at(k).enrollments += 1; });
    pieces.forEach(p => { const k = keyOfPiece(p); if (k !== null) at(k).spend += cents(p.amount); });
    costs.forEach(c => { const k = keyOfLead(c); if (k !== null) at(k).system += cents(c.brl); });
    return [...acc.entries()]
      .map(([k, v]) => rowOf(k, nameOf(k), v.leads, v.enrollments, v.spend, v.system))
      .sort((a, b) => b.adSpend - a.adSpend || b.enrollments - a.enrollments || b.leads - a.leads || a.name.localeCompare(b.name));
  };

  const byPolo = group(x => poloKey(x.poloId), p => poloKey(p.poloId), poloName);
  const byChannel = group(x => channelOfSource(x.source), p => p.channel, k => k);
  const byCampaign = group(x => x.campaign || null, p => p.campaign || null, k => k);
  const spent = pieces.reduce((t, p) => t + cents(p.amount), 0);
  const total = rowOf("total", "Total", leads.length, enrollments.length, spent, costs.reduce((t, c) => t + cents(c.brl), 0));
  return { total, byPolo, byChannel, byCampaign, spent: reais(spent) };
};

// ------------------------------------------------------------------ period and reading
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const monthStart = (month: string): string => `${month}-01`;
const monthEnd = (month: string): string => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
};

export interface CpePeriod { from: string; to: string; start: Date; end: Date; fromMonth: string; toMonth: string; monthsStart: Date; monthsEnd: Date }
// the dates on screen and the whole months of the spend they touch (at most 24 months)
export const periodOf = (q: { from?: any; to?: any }, today: string): CpePeriod | null => {
  const to = DAY.test(String(q.to || "")) ? String(q.to) : today;
  const from = DAY.test(String(q.from || "")) ? String(q.from) : `${to.slice(0, 8)}01`;
  if (from > to) return null;
  const fromMonth = from.slice(0, 7);
  const toMonth = to.slice(0, 7);
  const months = (Number(toMonth.slice(0, 4)) - Number(fromMonth.slice(0, 4))) * 12 + Number(toMonth.slice(5)) - Number(fromMonth.slice(5));
  if (months > 23) return null;
  return {
    from, to, fromMonth, toMonth,
    start: dayBounds(from).start, end: dayBounds(to).end,
    monthsStart: dayBounds(monthStart(fromMonth)).start, monthsEnd: dayBounds(monthEnd(toMonth)).end
  };
};

const select = async (sql: string, replacements: Record<string, unknown>): Promise<any[]> =>
  (await sequelize.query(portable(sql), { replacements: { ...institutionReplacements(), ...replacements }, type: QueryTypes.SELECT })) as any[];

// a spend of the university of the screen (none chosen: every spend); a spend with no university is of the university of the history
export const spendInInstitution = (spendInstitutionId: number | null | undefined, inst: AnalyticsInstitutionScope | null): boolean =>
  !inst || (spendInstitutionId ? Number(spendInstitutionId) === inst.id : !!inst.isLegacy);
const LEAD_IN = inInstitutionSql("l");

const SOURCE = "COALESCE(NULLIF(l.source, ''), 'Outro')";
const CAMPAIGN = "COALESCE(NULLIF(l.utmCampaign, ''), NULLIF(l.adHeadline, ''))";

// reads the rows of the period and computes (the coordination passes its polos)
export const costPerEnrollment = async (period: CpePeriod, onlyPolos: number[] | null): Promise<CpeResult & { rate: number; whatsapp: WaResult }> => {
  const tz = getAppTz();
  const rep = { start: period.start, end: period.end, mstart: period.monthsStart, mend: period.monthsEnd, fm: period.fromMonth, tm: period.toMonth, tz };
  const arrived = arrivedSql();
  const leadRows = await select(
    `SELECT l.id, l.poloId, ${SOURCE} AS source, ${CAMPAIGN} AS campaign, to_char(${arrived} AT TIME ZONE :tz, 'YYYY-MM') AS month,
       CASE WHEN ${arrived} BETWEEN :start AND :end THEN 1 ELSE 0 END AS inPeriod
     FROM Leads l WHERE l.isHistorical = false AND ${LEAD_IN} AND ${liveSql()} AND ${arrived} BETWEEN :mstart AND :mend`,
    rep
  );
  const enrollRows = await select(
    `SELECT l.id AS leadId, l.poloId, ${SOURCE} AS source, ${CAMPAIGN} AS campaign FROM Leads l
       WHERE l.wonAt BETWEEN :start AND :end AND l.isHistorical = false AND ${LEAD_IN}
     UNION ALL
     SELECT l.id AS leadId, COALESCE(e.poloId, l.poloId) AS poloId, ${SOURCE} AS source, ${CAMPAIGN} AS campaign
       FROM LeadEnrollments e JOIN Leads l ON l.id = e.leadId WHERE e.enrolledAt BETWEEN :start AND :end AND ${LEAD_IN}`,
    rep
  );
  const inst = analyticsInstitutionScope();
  const spendRows = (await select(`SELECT id, month, source, campaign, poloId, institutionId, amount FROM MarketingSpends WHERE month BETWEEN :fm AND :tm`, rep))
    .filter(s => spendInInstitution(s.institutionId, inst));
  // system costs of the period, of the leads of the period (new or enrolled in it)
  const leadIds = [...new Set([...leadRows.filter(l => Number(l.inPeriod) === 1).map(l => Number(l.id)), ...enrollRows.map(e => Number(e.leadId))])];
  const rate = Number(String(await getSetting("outbound_usd_brl", "5.40")).replace(",", ".")) || 5.4;
  let costRows: any[] = [];
  if (leadIds.length) {
    costRows = await select(
      `SELECT x.leadId, l.poloId, ${SOURCE} AS source, ${CAMPAIGN} AS campaign, SUM(x.usd) AS usd FROM (
         SELECT l2.id AS leadId, COALESCE(o.estimatedUsd, 0) AS usd FROM OutboundDeliveries o
           LEFT JOIN Tickets t ON t.id = o.ticketId
           JOIN Leads l2 ON l2.contactId = COALESCE(o.contactId, t.contactId)
           WHERE o.createdAt BETWEEN :start AND :end AND l2.id IN (:ids)
         UNION ALL
         SELECT a.leadId, COALESCE(a.estimatedUsd, 0) AS usd FROM AiUsage a WHERE a.createdAt BETWEEN :start AND :end AND a.leadId IN (:ids)
       ) x JOIN Leads l ON l.id = x.leadId GROUP BY x.leadId, l.poloId, l.source, l.utmCampaign, l.adHeadline`,
      { ...rep, ids: leadIds }
    );
  }
  const polos = await select(`SELECT id, name FROM Polos`, {});
  const id = (v: any): number | null => (v === null || v === undefined ? null : Number(v));
  const result = computeCostPerEnrollment({
    leads: leadRows.map(l => ({ id: Number(l.id), poloId: id(l.poloId), source: String(l.source), campaign: l.campaign || null, month: String(l.month), inPeriod: Number(l.inPeriod) === 1 })),
    enrollments: enrollRows.map(e => ({ leadId: Number(e.leadId), poloId: id(e.poloId), source: String(e.source), campaign: e.campaign || null })),
    spends: spendRows.map(s => ({ id: Number(s.id), month: String(s.month), source: String(s.source), campaign: s.campaign || null, poloId: id(s.poloId), amount: Number(s.amount) })),
    costs: costRows.map(c => ({ leadId: Number(c.leadId), poloId: id(c.poloId), source: String(c.source), campaign: c.campaign || null, brl: Number(c.usd || 0) * rate })),
    polos: polos.map(p => ({ id: Number(p.id), name: String(p.name) })),
    onlyPolos
  });
  return { ...result, rate, whatsapp: await whatsappCost(period, onlyPolos, rate) };
};

// ------------------------------------------------------------------ WhatsApp (tab "WhatsApp" of the same block)
// What the official numbers cost in the period: the Meta sends (OutboundDeliveries of whatsapp_cloud, the estimate in US$ times the rate of
// Configurações) by polo (the polo of the lead of the conversation; none = "Sem polo") and by number, the free service answers each number still
// has this month (OutboundServices/MonthBudget) and how many conversations started from an ad (Leads.adAt in the period).
export interface WaDelivery { whatsappId: number | null; poloId: number | null; messages: number; usd: number }
export interface WaRow { key: string; name: string; messages: number; brl: number; fromAds: number }
export interface WaNumberRow { whatsappId: number; name: string; messages: number; brl: number; freeAnswersLeft: number }
export interface WaInput {
  deliveries: WaDelivery[];
  ads: Array<{ poloId: number | null; n: number }>;
  numbers: Array<{ id: number; name: string }>;
  freeLeft: Map<number, number>;
  freePerNumber: number;
  polos: Array<{ id: number; name: string }>;
  rate: number;
  onlyPolos?: number[] | null;
}
export interface WaResult { rate: number; messages: number; brl: number; fromAds: number; byPolo: WaRow[]; byNumber: WaNumberRow[] }

const brlOf = (usd: number, rate: number): number => Math.round(Number(usd || 0) * rate * 100) / 100;

export const whatsappCostOf = (input: WaInput): WaResult => {
  const allowed = (poloId: number | null): boolean => !input.onlyPolos || (poloId !== null && input.onlyPolos.includes(poloId));
  const deliveries = input.deliveries.filter(d => allowed(d.poloId));
  const ads = input.ads.filter(a => allowed(a.poloId));
  const poloName = (k: string): string => (k === "none" ? NO_POLO : input.polos.find(p => String(p.id) === k)?.name || `Polo ${k}`);
  const polo = new Map<string, { messages: number; usd: number; fromAds: number }>();
  const at = (k: string) => {
    if (!polo.has(k)) polo.set(k, { messages: 0, usd: 0, fromAds: 0 });
    return polo.get(k)!;
  };
  deliveries.forEach(d => { const p = at(poloKey(d.poloId)); p.messages += d.messages; p.usd += d.usd; });
  ads.forEach(a => { at(poloKey(a.poloId)).fromAds += a.n; });
  const byPolo = [...polo.entries()]
    .map(([k, v]) => ({ key: k, name: poloName(k), messages: v.messages, brl: brlOf(v.usd, input.rate), fromAds: v.fromAds }))
    .sort((a, b) => b.brl - a.brl || b.messages - a.messages || b.fromAds - a.fromAds || a.name.localeCompare(b.name));
  const number = new Map<number, { messages: number; usd: number }>();
  deliveries.forEach(d => {
    if (!d.whatsappId) return;
    const n = number.get(d.whatsappId) || { messages: 0, usd: 0 };
    n.messages += d.messages;
    n.usd += d.usd;
    number.set(d.whatsappId, n);
  });
  // the administration sees every official number (also the ones that sent nothing); the coordination, the ones that sent for its polos
  const shown = input.onlyPolos ? input.numbers.filter(w => number.has(w.id)) : input.numbers;
  const byNumber = shown
    .map(w => ({
      whatsappId: w.id,
      name: w.name,
      messages: number.get(w.id)?.messages || 0,
      brl: brlOf(number.get(w.id)?.usd || 0, input.rate),
      freeAnswersLeft: input.freeLeft.has(w.id) ? (input.freeLeft.get(w.id) as number) : input.freePerNumber
    }))
    .sort((a, b) => b.brl - a.brl || b.messages - a.messages || a.name.localeCompare(b.name));
  const usd = deliveries.reduce((t, d) => t + d.usd, 0);
  return {
    rate: input.rate,
    messages: deliveries.reduce((t, d) => t + d.messages, 0),
    brl: brlOf(usd, input.rate),
    fromAds: ads.reduce((t, a) => t + a.n, 0),
    byPolo,
    byNumber
  };
};

export const whatsappCost = async (period: CpePeriod, onlyPolos: number[] | null, rate: number): Promise<WaResult> => {
  const rep = { start: period.start, end: period.end };
  // the polo of the conversation is the polo of its lead (the newest lead of the contact)
  const deliveries = await select(
    `SELECT x.whatsappId, x.poloId, COUNT(*) AS messages, SUM(x.usd) AS usd FROM (
       SELECT o.whatsappId, COALESCE(o.estimatedUsd, 0) AS usd,
         (SELECT l.poloId FROM Leads l WHERE l.contactId = COALESCE(o.contactId, t.contactId) ORDER BY l.id DESC LIMIT 1) AS poloId
       FROM OutboundDeliveries o LEFT JOIN Tickets t ON t.id = o.ticketId LEFT JOIN Whatsapps w ON w.id = o.whatsappId
       WHERE o.channel = 'whatsapp_cloud' AND ${inInstitutionSql("w")} AND o.status IN ('sending', 'sent', 'uncertain') AND o.createdAt BETWEEN :start AND :end
     ) x GROUP BY x.whatsappId, x.poloId`,
    rep
  );
  const ads = await select(`SELECT l.poloId, COUNT(*) AS n FROM Leads l WHERE l.adAt BETWEEN :start AND :end AND l.isHistorical = false AND ${LEAD_IN} GROUP BY l.poloId`, rep);
  const numbers = await select(`SELECT w.id, w.name FROM Whatsapps w WHERE w.channel = 'whatsapp_cloud' AND ${inInstitutionSql("w")} ORDER BY w.name`, {});
  const polos = await select(`SELECT id, name FROM Polos`, {});
  const { monthBudget } = await import("../OutboundServices/MonthBudget");
  const { FREE_SERVICE_PER_NUMBER } = await import("../ChannelServices/MetaRates");
  const budget = await monthBudget();
  const id = (v: any): number | null => (v === null || v === undefined ? null : Number(v));
  return whatsappCostOf({
    deliveries: deliveries.map(d => ({ whatsappId: id(d.whatsappId), poloId: id(d.poloId), messages: Number(d.messages || 0), usd: Number(d.usd || 0) })),
    ads: ads.map(a => ({ poloId: id(a.poloId), n: Number(a.n || 0) })),
    numbers: numbers.map(w => ({ id: Number(w.id), name: String(w.name) })),
    freeLeft: new Map(budget.byNumber.map(b => [b.whatsappId, b.freeAnswersLeft])),
    freePerNumber: FREE_SERVICE_PER_NUMBER,
    polos: polos.map(p => ({ id: Number(p.id), name: String(p.name) })),
    rate,
    onlyPolos
  });
};
