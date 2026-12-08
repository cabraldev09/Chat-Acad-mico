// The outcome of a block of a flow (A1): a closed list of codes. The counters keep only the code and the HTTP status (Segurança, 07/12):
// never the message of an exception, the body of an answer, a phone or a name. Anything not in the list becomes ERR_DESCONHECIDO.
export const FLOW_ERROR_CODES = [
  "ERR_SEND_FAILED", // the channel did not take the message (after one more try)
  "ERR_API_FAILED", // the API answered with an error status
  "ERR_API_UNREACHABLE", // the API did not answer (no status)
  "ERR_CRM_FAILED", // the CRM block could not do its change
  "ERR_TRANSFER_FAILED", // the conversation could not be handed over
  "ERR_AI_FAILED", // the AI block could not start
  "ERR_FLOW_FAILED", // another block failed
  "ERR_TEMPLATE_FAILED", // the approved template did not go out (not the official number, opted out, no consent, refused)
  "ERR_DESCONHECIDO"
] as const;
export const FLOW_WARNING_CODES = ["WARN_HUMAN_ATTENDING"] as const;

export type FlowCode = typeof FLOW_ERROR_CODES[number] | typeof FLOW_WARNING_CODES[number];

export const flowCode = (code: unknown): FlowCode => {
  const c = String(code || "");
  return ((FLOW_ERROR_CODES as readonly string[]).includes(c) || (FLOW_WARNING_CODES as readonly string[]).includes(c) ? c : "ERR_DESCONHECIDO") as FlowCode;
};

// an HTTP status, or null (only a 3-digit number is kept)
export const httpStatus = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 100 && n <= 599 ? n : null;
};

export interface Outcome {
  node: string;
  kind: "ok" | "warn" | "error";
  code?: FlowCode;
  status?: number | null;
}

// the code of a failure thrown by a block, by its type (the message of the exception is never read)
export const codeOfBlock = (type: string): FlowCode =>
  type === "crm" || type === "commercial" || type === "setfield" ? "ERR_CRM_FAILED" : type === "transfer" ? "ERR_TRANSFER_FAILED" : type === "ai" ? "ERR_AI_FAILED" : "ERR_FLOW_FAILED";

// each block of the path counts once as ok, unless the step said it warned or failed there
export const outcomesOf = (path: string[], outcomes: Outcome[] = []): Outcome[] => {
  const told = new Map<string, number>();
  outcomes.forEach(o => told.set(o.node, (told.get(o.node) || 0) + 1));
  const passed = new Map<string, number>();
  path.forEach(id => passed.set(id, (passed.get(id) || 0) + 1));
  const ok: Outcome[] = [];
  passed.forEach((n, id) => {
    for (let i = 0; i < Math.max(0, n - (told.get(id) || 0)); i += 1) ok.push({ node: id, kind: "ok" });
  });
  return [...outcomes, ...ok];
};
