// The Diagnosis of the portfolio (CRM-C): what the reading of the copied conversations found, by number, in six situations the owner reads
// at a glance. The reading itself stays as it is (the leads go to the funnel by themselves); this only shows it and lets it be corrected.
export type Situation = "quente" | "retomar" | "esquecido" | "perdido" | "confirmar" | "pessoal";
export const SITUATIONS: Situation[] = ["quente", "retomar", "esquecido", "perdido", "confirmar", "pessoal"];
export const SITUATION_LABEL: Record<Situation, string> = {
  quente: "Quentes",
  retomar: "Para retomar",
  esquecido: "Esquecidos",
  perdido: "Perdidos",
  confirmar: "Matrículas a confirmar",
  pessoal: "Não é lead"
};

// the situation of one reading, from the result it saved (null: a conversation with nothing to show, e.g. still unread)
export const situationOf = (result: any): Situation | null => {
  if (!result || typeof result !== "object") return null;
  if (result.action === "nao_lead") return "pessoal";
  if (result.action === "confirmar") return "confirmar";
  switch (result.categoria) {
    case "qualificado": return "quente";
    case "follow_up": return "retomar";
    case "esquecido": return "esquecido";
    case "perdido": return "perdido";
    default: break;
  }
  if (result.situation === "desistiu") return "perdido";
  if (["andamento", "recuperar"].includes(result.action)) return "retomar";
  return null;
};

export const parseResult = (text: unknown): any => {
  if (!text) return null;
  try { return typeof text === "string" ? JSON.parse(text) : text; } catch { return null; }
};

export const countSituations = (results: unknown[]): Record<Situation, number> => {
  const out = Object.fromEntries(SITUATIONS.map(s => [s, 0])) as Record<Situation, number>;
  results.forEach(r => { const s = situationOf(parseResult(r)); if (s) out[s] += 1; });
  return out;
};

export const DIAGNOSIS_ACTIONS = ["etapa", "nao_lead", "voltar_funil"] as const;
export type DiagnosisAction = typeof DIAGNOSIS_ACTIONS[number];
export const MAX_BATCH = 200;
