// When a lead arrived and whether it is new: one rule for every count of leads by period (CRM, Estatísticas, Meu desempenho, relatórios).
// A lead arrives with the first message of the person; a lead of the imported portfolio (the person wrote long before the lead existed,
// or the lead came from the reading of a connected WhatsApp) is shown apart, never as a new lead nor as "waiting for a first contact".
export const IMPORTED = "importado";
// the gap that makes a lead part of the portfolio: the person had written more than a day before the lead was made
export const PORTFOLIO_GAP_MS = 86400000;

export const arrivedSql = (alias = "l"): string => `COALESCE(${alias}.firstMessageAt, ${alias}.createdAt)`;
export const liveSql = (alias = "l"): string => `${alias}.origin <> '${IMPORTED}'`;

export const originOf = (firstMessageAt: Date | null, createdAt: Date, imported = false): "novo" | "importado" =>
  imported || (firstMessageAt && createdAt.getTime() - firstMessageAt.getTime() > PORTFOLIO_GAP_MS) ? IMPORTED : "novo";
