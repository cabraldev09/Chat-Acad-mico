// The record of what changed in a lead (GET /api/v1/eventos, and the history of the lead): which field, the value before and after, and
// who did it (a person of the team, the API or the system). Kept in the history of the lead (LeadActivities "system") with meta.changes;
// a stage move is kept as it always was (type "stage", meta { from, to }).
export const TRACKED: Record<string, string> = { ownerId: "Responsável", courseId: "Curso", source: "Origem", name: "Nome", email: "E-mail", city: "Cidade" };

type Change = { from: any; to: any };

const norm = (v: any) => (v === undefined || v === "" ? null : v);
const same = (a: any, b: any) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

// what changed between the lead before and the patch (only the fields of TRACKED and the custom fields, by their code)
export const diffLead = (before: Record<string, any>, patch: Record<string, any>): Record<string, Change> => {
  const out: Record<string, Change> = {};
  Object.keys(TRACKED).forEach(k => {
    if (patch[k] !== undefined && !same(before[k], patch[k])) out[k] = { from: norm(before[k]), to: norm(patch[k]) };
  });
  if (patch.customFields !== undefined) {
    const a = before.customFields || {};
    const b = patch.customFields || {};
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach(code => {
      if (!same(a[code], b[code])) out[`customFields.${code}`] = { from: norm(a[code]), to: norm(b[code]) };
    });
  }
  return out;
};

const label = (key: string) => (key.startsWith("customFields.") ? key.slice("customFields.".length) : TRACKED[key] || key);

// one line in the history of the lead with what changed; nothing when nothing changed. via: "pessoa" | "api" | "sistema"
export const logChanges = async (leadId: number, actorId: number | null, changes: Record<string, Change>, via: "pessoa" | "api" | "sistema", text?: string): Promise<void> => {
  const keys = Object.keys(changes);
  if (!keys.length) return;
  const { addActivity } = await import("./LeadCore");
  await addActivity(leadId, actorId, "system", text || `Alterado${via === "api" ? " pela API" : ""}: ${keys.map(label).join(", ")}`, { changes, via });
};
