// The texts of a proposal go to the STUDENT (PDF, public page, WhatsApp): never a note to the consultant. The notice of the projection says
// the yearly correction with the numbers of the model itself ({{reajuste_min}} and {{reajuste_max}}), so the text and the table never disagree.
export const DEFAULT_DISCLAIMER =
  "A mensalidade é corrigida uma vez por ano, entre {{reajuste_min}}% e {{reajuste_max}}%. A projeção abaixo mostra os dois cenários para você planejar os próximos semestres; ela é uma estimativa, não um valor garantido.";

// the old default, written to the consultant ("Apresente ao aluno..."), still saved in some models and proposals
export const OLD_DISCLAIMER_START = "Apresente ao aluno uma faixa de planejamento";

const pct = (v: unknown): string => {
  const n = Number(v);
  return Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace(".", ",") : "";
};

// the notice as the student reads it: the old consultant note becomes the default, and the variables get the numbers of the proposal
export const studentDisclaimer = (text: string | null | undefined, annualMin: unknown, annualMax: unknown): string => {
  const raw = String(text || "").trim();
  const base = !raw || raw.startsWith(OLD_DISCLAIMER_START) ? (raw ? DEFAULT_DISCLAIMER : "") : raw;
  return base.replace(/\{\{\s*reajuste_min\s*\}\}/gi, pct(annualMin)).replace(/\{\{\s*reajuste_max\s*\}\}/gi, pct(annualMax));
};
