// What a consultant did not do of the sales process, from the facts of each conversation (no AI): the picture of the process of each
// conversation (CopilotSnapshots.doneKeys, from Process.readConversation and the CRM) and the rule of Estatísticas: a required step is
// "skipped" when it was not done while a later step of the process was. Pure: no database here.

export interface StepDef { key: string; label?: string; optional?: boolean }

// which required steps a conversation skipped: a step not done while a later step of the process is done
export const skippedSteps = (order: StepDef[], doneKeys: string[]): string[] => {
  const done = new Set(doneKeys);
  const required = order.filter(s => !s.optional);
  let lastDone = -1;
  required.forEach((s, i) => { if (done.has(s.key)) lastDone = i; });
  return required.slice(0, Math.max(0, lastDone)).filter(s => !done.has(s.key)).map(s => s.key);
};

const keysOf = (v: any): string[] => {
  if (Array.isArray(v)) return v.map(String);
  try { const parsed = JSON.parse(String(v || "[]")); return Array.isArray(parsed) ? parsed.map(String) : []; } catch (_) { return []; }
};

export interface ProcessSummary { conversations: number; steps: Array<{ key: string; label: string; done: number; skipped: number; share: number }> }

// per required step: in how many conversations it was done, in how many it was skipped, and that share; the most skipped first
export const summarizeProcess = (snaps: Array<{ doneKeys: any }>, steps: StepDef[]): ProcessSummary => {
  if (!snaps.length) return { conversations: 0, steps: [] };
  const done = new Map<string, number>();
  const skipped = new Map<string, number>();
  snaps.forEach(s => {
    const keys = keysOf(s.doneKeys);
    keys.forEach(k => done.set(k, (done.get(k) || 0) + 1));
    skippedSteps(steps, keys).forEach(k => skipped.set(k, (skipped.get(k) || 0) + 1));
  });
  const out = steps.filter(s => !s.optional).map(s => {
    const n = skipped.get(s.key) || 0;
    return { key: s.key, label: s.label || s.key, done: done.get(s.key) || 0, skipped: n, share: Math.round((n / snaps.length) * 1000) / 10 };
  });
  return { conversations: snaps.length, steps: out.sort((a, b) => b.skipped - a.skipped) };
};
