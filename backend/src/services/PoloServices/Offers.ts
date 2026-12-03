import AppError from "../../errors/AppError";
import { normalizeModality } from "../../helpers/CourseModality";
import PoloCourseOffer from "../../models/PoloCourseOffer";

// WHAT EACH POLO MAY SELL (new EAD regulation). The administration or the coordination of the polo ticks, in Polos e equipes, the courses and
// the formats (EAD, semipresencial) the polo is authorized to offer. It is opt-in: a polo with no row sells everything, as before. Once a
// polo has at least one row, only what is ticked may be offered there: the proposal refuses the rest and the commercial agent says the
// course is not offered at that polo and hands the conversation to the consultant. This is the one place that decides it.
export const OFFER_MODALITIES = ["ead", "semipresencial"] as const;
export type OfferModality = typeof OFFER_MODALITIES[number];

export const OFFER_MODALITY_LABEL: Record<OfferModality, string> = { ead: "EAD", semipresencial: "semipresencial" };

// the format of a course or a lead as one of the two of the table ("EAD Digital" → ead, "Semi presencial" → semipresencial); null = other
export const offerModalityOf = (v: unknown): OfferModality | null => {
  const n = normalizeModality(v);
  return n === "EAD" ? "ead" : n === "Semipresencial" ? "semipresencial" : null;
};

export interface OfferDecision {
  // the polo has at least one row (the rule is on for it)
  restricted: boolean;
  // the course (and the format, when known) may be offered at the polo
  allowed: boolean;
  // the formats of this course the polo may offer
  modalities: OfferModality[];
}

const FREE: OfferDecision = { restricted: false, allowed: true, modalities: [] };

// The rule, without the database: the rows of ONE polo, the course and its format. Without a format of the table (unknown, presencial),
// the course is allowed when the polo offers it in any format.
export const decideOffer = (rows: Array<{ courseId: number | string; modality: string }>, courseId: number | null | undefined, modality?: unknown): OfferDecision => {
  if (!rows.length) return FREE;
  const modalities = [...new Set(rows.filter(r => Number(r.courseId) === Number(courseId)).map(r => r.modality))].filter(m => (OFFER_MODALITIES as readonly string[]).includes(m)) as OfferModality[];
  // nothing to check without a course
  if (!courseId) return { restricted: true, allowed: true, modalities };
  const want = offerModalityOf(modality);
  return { restricted: true, allowed: want ? modalities.includes(want) : modalities.length > 0, modalities };
};

export const checkPoloOffer = async (poloId: number | null | undefined, courseId: number | null | undefined, modality?: unknown): Promise<OfferDecision> => {
  if (!poloId) return FREE;
  const rows = (await PoloCourseOffer.findAll({ where: { poloId }, attributes: ["courseId", "modality"], raw: true })) as unknown as Array<{ courseId: number; modality: string }>;
  return decideOffer(rows, courseId, modality);
};

const modalityPart = (modality: unknown): string => {
  const m = offerModalityOf(modality);
  return m ? ` no formato ${OFFER_MODALITY_LABEL[m]}` : "";
};

// what the consultant reads on the proposal screen
export const offerWarningText = (courseName: string, poloName: string | null, modality?: unknown): string =>
  `O polo ${poloName || "deste lead"} não oferece ${courseName ? `o curso ${courseName}` : "este curso"}${modalityPart(modality)}. Escolha outro curso ou formato, ou confira os cursos do polo em Polos e equipes.`;

// what the commercial agent tells the person: plain, no promise, and the consultant takes over
export const notOfferedAtPoloText = (courseName: string, poloName: string | null, modality?: unknown): string =>
  `O curso ${courseName || "que você escolheu"}${modalityPart(modality)} não é oferecido no polo ${poloName || "da sua região"}. Vou encaminhar o seu atendimento para o consultor, que vai te mostrar as opções disponíveis. Um momento, por favor.`;

// the proposal of a lead: refused when the polo of the lead restricts its offer and this course or format is not in it
export const assertOffered = async (poloId: number | null | undefined, courseId: number | null | undefined, modality?: unknown): Promise<void> => {
  const d = await checkPoloOffer(poloId, courseId, modality);
  if (!d.allowed) throw new AppError("ERR_POLO_COURSE_NOT_OFFERED", 400);
};
