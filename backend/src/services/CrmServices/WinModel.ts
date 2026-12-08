import { QueryTypes } from "sequelize";

// the database and the settings are loaded only when the model runs: the math below is tested on its own
const db = async () => (await import("../../database")).default;
const settings = async () => import("../../helpers/AppSettings");
const log = async () => (await import("../../utils/logger")).logger;

// Onda 4, item 1: the chance of enrollment of each open lead, with no AI. A plain logistic regression trained once a day on the leads of
// this installation that were closed in the last year (enrolled = 1, lost = 0), using only what was known BEFORE the decision (the stage
// is left out: it would give the answer away). It is shown only when there is enough history (MIN_CLOSED closed leads, MIN_EACH of each
// side); otherwise nothing is shown as a number. Each lead keeps the sentences that weighed most, so the % always comes with the why.
// Settings: crm_win_model_enabled (on by default: it only computes, it never sends anything), crm_win_model (the trained model, JSON).

export const MIN_CLOSED = 200;
export const MIN_EACH = 20;
const TRAIN_DAYS = 365;
const SCORE_DAYS = 180;

export interface WinRow {
  id: number;
  y: number | null;
  source: string | null;
  hasCourse: boolean;
  timeline: string | null;
  firstMinutes: number | null;
  grades: number;
  proposals: number;
  viewed: number;
  views: number;
  inbound: number;
  human: number;
  idleDays: number;
  temperature: string | null;
}

export interface WinModel {
  version: 1;
  trainedAt: string;
  closed: number;
  won: number;
  insufficient: boolean;
  auc: number | null;
  names: string[];
  mean: number[];
  std: number[];
  weights: number[];
  bias: number;
  sources: string[];
}

const TIMELINE: Record<string, number> = { "Quer matricular agora": 1, "Decide esta semana": 0.66, "Decide este mês": 0.33 };
const BASE_NAMES = ["fast", "noContact", "course", "timeline", "grade", "proposal", "viewed", "views", "inbound", "human", "idle", "hot", "warm"];

// the numbers of one lead, in the order of `names`
export const featuresOf = (r: WinRow, sources: string[]): number[] => [
  r.firstMinutes !== null && r.firstMinutes <= 15 ? 1 : 0,
  r.firstMinutes === null ? 1 : 0,
  r.hasCourse ? 1 : 0,
  TIMELINE[r.timeline || ""] || 0,
  r.grades > 0 ? 1 : 0,
  r.proposals > 0 ? 1 : 0,
  r.viewed > 0 ? 1 : 0,
  Math.log1p(Math.max(0, r.views)),
  Math.log1p(Math.max(0, r.inbound)),
  Math.log1p(Math.max(0, r.human)),
  Math.min(30, Math.max(0, r.idleDays)) / 30,
  r.temperature === "hot" ? 1 : 0,
  r.temperature === "warm" ? 1 : 0,
  ...sources.map(s => (r.source === s ? 1 : 0))
];

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

// the area under the ROC curve of the training data: how well the model orders enrolled above lost (0.5 = chance, 1 = perfect)
export const aucOf = (scores: number[], ys: number[]): number | null => {
  const pairs = scores.map((s, i) => ({ s, y: ys[i] })).sort((a, b) => a.s - b.s);
  const pos = ys.filter(y => y === 1).length;
  const neg = ys.length - pos;
  if (!pos || !neg) return null;
  let rank = 0;
  let sum = 0;
  for (let i = 0; i < pairs.length; ) {
    let j = i;
    while (j < pairs.length && pairs[j].s === pairs[i].s) j += 1;
    const avg = (i + 1 + j) / 2;
    for (let k = i; k < j; k += 1) if (pairs[k].y === 1) sum += avg;
    rank = j;
    i = j;
  }
  void rank;
  return Math.round(((sum - (pos * (pos + 1)) / 2) / (pos * neg)) * 1000) / 1000;
};

// gradient descent with a little L2: small, stable and the same result every day for the same data
export const train = (rows: WinRow[], now = new Date()): WinModel => {
  const labeled = rows.filter(r => r.y === 0 || r.y === 1);
  const won = labeled.filter(r => r.y === 1).length;
  const lost = labeled.length - won;
  // the sources that appear at least 15 times, at most 6 of them (the rest count as "other")
  const counts = new Map<string, number>();
  labeled.forEach(r => { if (r.source) counts.set(r.source, (counts.get(r.source) || 0) + 1); });
  const sources = [...counts.entries()].filter(([, n]) => n >= 15).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s]) => s);
  const names = [...BASE_NAMES, ...sources.map(s => `src:${s}`)];
  const empty: WinModel = { version: 1, trainedAt: now.toISOString(), closed: labeled.length, won, insufficient: true, auc: null, names, mean: [], std: [], weights: [], bias: 0, sources };
  if (labeled.length < MIN_CLOSED || won < MIN_EACH || lost < MIN_EACH) return empty;

  const X = labeled.map(r => featuresOf(r, sources));
  const y = labeled.map(r => Number(r.y));
  const d = names.length;
  const mean = Array.from({ length: d }, (_, j) => X.reduce((t, x) => t + x[j], 0) / X.length);
  const std = Array.from({ length: d }, (_, j) => {
    const v = X.reduce((t, x) => t + (x[j] - mean[j]) ** 2, 0) / X.length;
    return Math.sqrt(v) || 1;
  });
  const Z = X.map(x => x.map((v, j) => (v - mean[j]) / std[j]));
  const w = new Array(d).fill(0);
  let b = Math.log((won + 1) / (lost + 1));
  const lr = 0.3;
  const l2 = 0.01;
  for (let it = 0; it < 600; it += 1) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    for (let i = 0; i < Z.length; i += 1) {
      const err = sigmoid(b + Z[i].reduce((t, v, j) => t + v * w[j], 0)) - y[i];
      gb += err;
      for (let j = 0; j < d; j += 1) gw[j] += err * Z[i][j];
    }
    b -= (lr * gb) / Z.length;
    for (let j = 0; j < d; j += 1) w[j] -= lr * (gw[j] / Z.length + l2 * w[j]);
  }
  const scores = Z.map(z => b + z.reduce((t, v, j) => t + v * w[j], 0));
  return { ...empty, insufficient: false, auc: aucOf(scores, y), mean, std, weights: w.map(v => Math.round(v * 10000) / 10000), bias: Math.round(b * 10000) / 10000 };
};

// what each sign means to a person, in favour or against (null: not worth saying)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const reasonText = (name: string, r: WinRow, up: boolean): string | null => {
  switch (name) {
    case "fast": return up && r.firstMinutes !== null && r.firstMinutes <= 15 ? "foi atendido em até 15 minutos" : null;
    case "noContact": return !up && r.firstMinutes === null ? "ainda sem primeiro contato" : null;
    case "course": return up ? (r.hasCourse ? "já escolheu o curso" : null) : !r.hasCourse ? "ainda sem curso escolhido" : null;
    case "timeline": return up && r.timeline ? `disse "${r.timeline.toLowerCase()}"` : null;
    case "grade": return up ? (r.grades > 0 ? "recebeu a grade" : null) : r.grades === 0 ? "ainda sem a grade do curso" : null;
    case "proposal": return up ? (r.proposals > 0 ? "recebeu a proposta" : null) : r.proposals === 0 ? "ainda sem proposta" : null;
    case "viewed": return up && r.viewed > 0 ? "viu a proposta" : null;
    case "views": return up && r.views > 1 ? `abriu a proposta ${r.views} vezes` : null;
    case "inbound": return up ? (r.inbound > 0 ? `mandou ${plural(r.inbound, "mensagem", "mensagens")}` : null) : r.inbound === 0 ? "ainda não respondeu" : null;
    case "human": return up ? (r.human > 0 ? "já conversou com o consultor" : null) : r.human === 0 ? "ainda sem conversa com o consultor" : null;
    case "idle": return r.inbound === 0 ? null : up ? (r.idleDays <= 2 ? "respondeu há pouco" : null) : r.idleDays >= 3 ? `sem resposta há ${Math.round(r.idleDays)} dias` : null;
    case "hot": return up && r.temperature === "hot" ? "está quente na conversa" : null;
    case "warm": return up && r.temperature === "warm" ? "está morno na conversa" : null;
    default: return null;
  }
};

export interface WinScore { chance: number; up: string[]; down: string[] }

// the chance of one lead (0 to 100) and the two signs that weighed most in favour and the one that weighed most against
export const scoreOf = (model: WinModel, r: WinRow): WinScore | null => {
  if (model.insufficient || !model.weights.length) return null;
  const x = featuresOf(r, model.sources);
  const contrib = x.map((v, j) => model.weights[j] * ((v - model.mean[j]) / model.std[j]));
  const chance = Math.round(sigmoid(model.bias + contrib.reduce((t, c) => t + c, 0)) * 100);
  const order = contrib.map((c, j) => ({ c, name: model.names[j] }));
  const up = order.filter(o => o.c > 0.05).sort((a, b) => b.c - a.c).map(o => reasonText(o.name, r, true)).filter(Boolean).slice(0, 2) as string[];
  const down = order.filter(o => o.c < -0.05).sort((a, b) => a.c - b.c).map(o => reasonText(o.name, r, false)).filter(Boolean).slice(0, 1) as string[];
  return { chance: Math.max(1, Math.min(99, chance)), up, down };
};

// the signs of the leads, each one counted up to its reference moment: the day it was decided (closed leads) or now (open leads)
const rowsSql = (where: string) => `
  SELECT l.id,
    CASE WHEN s.type = 'won' OR l."wonAt" IS NOT NULL OR l."enrolledAt" IS NOT NULL THEN 1 WHEN s.type = 'lost' OR l."lostAt" IS NOT NULL THEN 0 ELSE NULL END AS y,
    l.source, (l."courseId" IS NOT NULL) AS "hasCourse", l."decisionTimeline" AS timeline,
    CASE WHEN l."firstContactAt" IS NULL OR l."firstContactAt" > r.ref THEN NULL ELSE EXTRACT(EPOCH FROM (l."firstContactAt" - l."createdAt")) / 60 END AS "firstMinutes",
    (SELECT COUNT(*) FROM "LeadActivities" a WHERE a."leadId" = l.id AND a.type = 'grade_sent' AND a."createdAt" <= r.ref) AS grades,
    (SELECT COUNT(*) FROM "Proposals" p WHERE p."leadId" = l.id AND p."sentAt" IS NOT NULL AND p."sentAt" <= r.ref) AS proposals,
    (SELECT COUNT(*) FROM "Proposals" p WHERE p."leadId" = l.id AND p."viewedAt" IS NOT NULL AND p."viewedAt" <= r.ref) AS viewed,
    (SELECT COALESCE(SUM(GREATEST(p."viewCount", 1)), 0) FROM "Proposals" p WHERE p."leadId" = l.id AND p."viewedAt" IS NOT NULL AND p."viewedAt" <= r.ref) AS views,
    COALESCE(m.inbound, 0) AS inbound, COALESCE(m.human, 0) AS human,
    EXTRACT(EPOCH FROM (r.ref - COALESCE(m."lastIn", l."createdAt"))) / 86400 AS "idleDays",
    lc.temperature
  FROM "Leads" l
  JOIN "LeadStages" s ON s.id = l."stageId"
  LEFT JOIN "LeadCommercials" lc ON lc."leadId" = l.id
  CROSS JOIN LATERAL (SELECT COALESCE(l."wonAt", l."enrolledAt", l."lostAt", NOW()) AS ref) r
  LEFT JOIN LATERAL (
    SELECT COUNT(*) FILTER (WHERE m."fromMe" = false) AS inbound,
           COUNT(*) FILTER (WHERE m."fromMe" = true AND m."authorUserId" > 0) AS human,
           MAX(m."createdAt") FILTER (WHERE m."fromMe" = false) AS "lastIn"
      FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId"
     WHERE l."contactId" IS NOT NULL AND t."contactId" = l."contactId" AND t."isGroup" = false AND m."createdAt" <= r.ref
  ) m ON true
  WHERE l."isHistorical" = false AND ${where}`;

const toRow = (r: any): WinRow => ({
  id: Number(r.id),
  y: r.y === null || r.y === undefined ? null : Number(r.y),
  source: r.source || null,
  hasCourse: r.hasCourse === true || r.hasCourse === 1 || r.hasCourse === "t",
  timeline: r.timeline || null,
  firstMinutes: r.firstMinutes === null || r.firstMinutes === undefined ? null : Math.max(0, Number(r.firstMinutes)),
  grades: Number(r.grades) || 0,
  proposals: Number(r.proposals) || 0,
  viewed: Number(r.viewed) || 0,
  views: Number(r.views) || 0,
  inbound: Number(r.inbound) || 0,
  human: Number(r.human) || 0,
  idleDays: Math.max(0, Number(r.idleDays) || 0),
  temperature: r.temperature || null
});

export const winModelEnabled = async (): Promise<boolean> => (await (await settings()).getSetting("crm_win_model_enabled", "true")) !== "false";

export const readWinModel = async (): Promise<WinModel | null> => {
  try {
    const m = JSON.parse(await (await settings()).getSetting("crm_win_model", "null"));
    return m && m.version === 1 ? m : null;
  } catch (e) {
    return null;
  }
};

// trains on the closed leads and writes the chance of every open lead (null when there is no valid model or it is off)
export const runWinModel = async (): Promise<{ model: WinModel | null; scored: number }> => {
  const sequelize = await db();
  const { setSetting } = await settings();
  const logger = await log();
  if (!(await winModelEnabled())) {
    await sequelize.query(`UPDATE "Leads" SET "winChance" = NULL, "winReasons" = NULL WHERE "winChance" IS NOT NULL OR "winReasons" IS NOT NULL`);
    return { model: null, scored: 0 };
  }
  const closed = ((await sequelize.query(
    `${rowsSql(`(s.type IN ('won', 'lost') OR l."wonAt" IS NOT NULL OR l."lostAt" IS NOT NULL OR l."enrolledAt" IS NOT NULL)
       AND COALESCE(l."wonAt", l."enrolledAt", l."lostAt", l."updatedAt") > NOW() - INTERVAL '${TRAIN_DAYS} days'`)}
     ORDER BY l.id DESC LIMIT 6000`,
    { type: QueryTypes.SELECT }
  )) as any[]).map(toRow);
  const model = train(closed);
  await setSetting("crm_win_model", JSON.stringify(model));
  if (model.insufficient) {
    await sequelize.query(`UPDATE "Leads" SET "winChance" = NULL, "winReasons" = NULL WHERE "winChance" IS NOT NULL OR "winReasons" IS NOT NULL`);
    logger.info(`Chance de matrícula: dados insuficientes (${model.closed} leads encerrados, ${model.won} matrículas)`);
    return { model, scored: 0 };
  }
  const open = ((await sequelize.query(
    `${rowsSql(`s.type NOT IN ('won', 'lost') AND l."wonAt" IS NULL AND l."lostAt" IS NULL AND l."enrolledAt" IS NULL
       AND COALESCE(l."lastContactAt", l."createdAt") > NOW() - INTERVAL '${SCORE_DAYS} days'`)}`,
    { type: QueryTypes.SELECT }
  )) as any[]).map(toRow);
  // the leads that left the open list lose the number they had
  await sequelize.query(
    `UPDATE "Leads" l SET "winChance" = NULL, "winReasons" = NULL FROM "LeadStages" s
      WHERE s.id = l."stageId" AND l."winChance" IS NOT NULL
        AND (s.type IN ('won', 'lost') OR l."wonAt" IS NOT NULL OR l."lostAt" IS NOT NULL OR l."enrolledAt" IS NOT NULL OR l."isHistorical" = true
             OR COALESCE(l."lastContactAt", l."createdAt") <= NOW() - INTERVAL '${SCORE_DAYS} days')`
  );
  let scored = 0;
  for (let i = 0; i < open.length; i += 200) {
    const part = open.slice(i, i + 200).map(r => ({ id: r.id, s: scoreOf(model, r) })).filter(x => x.s) as Array<{ id: number; s: WinScore }>;
    if (!part.length) continue;
    const values = part.map((x, k) => `(:id${k}, :c${k}, :r${k})`).join(", ");
    const replacements: Record<string, any> = {};
    part.forEach((x, k) => { replacements[`id${k}`] = x.id; replacements[`c${k}`] = x.s.chance; replacements[`r${k}`] = JSON.stringify({ up: x.s.up, down: x.s.down }); });
    // eslint-disable-next-line no-await-in-loop
    await sequelize.query(`UPDATE "Leads" l SET "winChance" = v.c::int, "winReasons" = v.r FROM (VALUES ${values}) AS v(id, c, r) WHERE l.id = v.id::int`, { replacements });
    scored += part.length;
  }
  logger.info(`Chance de matrícula: modelo treinado com ${model.closed} leads (AUC ${model.auc}), ${scored} leads abertos com chance`);
  return { model, scored };
};

// the status for the settings screen: no coefficients, only what a person can read
export const winModelStatus = async () => {
  const model = await readWinModel();
  return {
    enabled: await winModelEnabled(),
    trainedAt: model?.trainedAt || null,
    closed: model?.closed ?? null,
    won: model?.won ?? null,
    insufficient: model ? model.insufficient : null,
    auc: model?.auc ?? null,
    minClosed: MIN_CLOSED,
    minEach: MIN_EACH
  };
};
