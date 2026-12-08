import { STAGE_RANK } from "../CommercialServices/Rules";

// THE ONE RULE for every AI that moves a lead in the funnel (the reading of the conversations, the follow-up of the attendances, the
// commercial agent, its handoff and its tool, and the run that went quiet). Decided with the owner (08/12): the AI moves a lead by itself
// ONLY FORWARD and ONLY AS FAR AS THE FACTS PROVE (the team answered, the lead replied, the grade, the analysis, the proposal, the form or
// the proof of payment). Everything else becomes a SUGGESTION a person confirms in one click: losing the lead, "no answer", going back,
// leaving a column a person owns, reopening a lost lead, or a step further than the facts show. A won or enrolled lead is never touched,
// a low certainty never moves or suggests anything, and a stage that is not known is ignored. Pure: no database here.
//
// What stays outside (not an AI deciding): the rules the management configured (stage triggers, flows), the first human reply, the
// transcript that arrived, the official enrollment and a person moving the card.

export type Certainty = "alta" | "media" | "baixa";
export const CERTAINTIES: Certainty[] = ["alta", "media", "baixa"];

export interface JudgeInput {
  // the key of the current column (null = a column outside the commercial map, where a person put the lead)
  currentKey: string | null;
  currentType: "open" | "won" | "lost" | null;
  // won or enrolled (wonAt, enrolledAt, a won column or an enrollment)
  locked: boolean;
  // the stage key the AI wants
  target: string | null;
  // the highest stage the facts prove (provenFloor)
  floor: string | null;
  // how sure the AI says it is; null = a rule of the code (no model), counted as "alta"
  certainty?: Certainty | null;
}

export interface Verdict {
  // the column to move to now (proven), or null
  move: string | null;
  // the column to suggest to a person, or null
  suggest: string | null;
  why: string;
}

// the stages a person decides: leaving the journey, a pause, or a person taking over
export const SITUATION_KEYS = ["no_interest", "no_response", "follow_up", "human_service"];
// columns a person owns from here on: the AI only moves the lead out of them forward and with proof
const OWNED = ["proposal", "enrollment_in_progress", "human_service"];
const PAUSES = ["no_response", "follow_up"];

const rank = (key: string | null): number => (key && key in STAGE_RANK ? STAGE_RANK[key] : -1);
const known = (key: string | null): boolean => !!key && (key in STAGE_RANK || SITUATION_KEYS.includes(key));

export const judge = (i: JudgeInput): Verdict => {
  const skip = (why: string): Verdict => ({ move: null, suggest: null, why });
  const suggest = (why: string, to: string | null = i.target): Verdict => ({ move: null, suggest: to, why });
  if (!i.target || !known(i.target)) return skip("sem etapa válida");
  if (i.locked || i.currentType === "won") return skip("o lead já é matriculado ou ganho");
  // the enrollment is official only (the confirmation with the RGM): never moved nor suggested by an AI
  if (i.target === "enrolled") return skip("a matrícula só é confirmada pela equipe");
  if (i.certainty === "baixa") return skip("a IA não tem certeza");
  if (i.currentKey === i.target) return skip("o lead já está nesta etapa");
  if (i.currentType === "lost") return suggest("o lead está perdido: voltar ao funil só com a confirmação de uma pessoa");
  if (SITUATION_KEYS.includes(i.target)) return suggest("perder, pausar ou passar a uma pessoa é decisão da equipe");
  if (!i.currentKey) return suggest("o lead está numa coluna escolhida por uma pessoa");
  // a pause ("Sem resposta", "Follow-up") is left going forward in the journey when the facts prove it (the lead is talking again)
  const inPause = PAUSES.includes(i.currentKey);
  const current = inPause ? -1 : rank(i.currentKey);
  const target = rank(i.target);
  // a stage the lead already passed: what the team did is never undone (and asking it every message would be noise)
  if (target <= current) return skip("o lead já passou desta etapa");
  const floor = rank(i.floor);
  const sure = i.certainty !== "media";
  // forward and proven: moves
  if (sure && floor >= target) return { move: i.target, suggest: null, why: "a conversa prova esta etapa" };
  // the facts prove part of the way: moves as far as proven, and suggests the rest
  if (sure && floor > current && floor >= 0 && !OWNED.includes(i.currentKey)) {
    const floorKey = i.floor as string;
    return { move: floorKey, suggest: i.target, why: "a conversa prova só parte do caminho" };
  }
  return suggest("a conversa ainda não prova esta etapa");
};

// What the facts prove, as the highest stage of the journey. Each source gives what it knows for sure: the conversation (Evidence
// facts), the analysis on record, the proposal and the form on record, and the qualification the code checks on the recorded data.
export interface ProofFacts {
  teamWrote?: boolean;
  leadReplied?: boolean;
  gradeSent?: boolean;
  qualified?: boolean;
  transcriptReceived?: boolean;
  analysis?: "requested" | "in_progress" | "completed" | string | null;
  proposalSent?: boolean;
  paymentAsked?: boolean;
  fichaSent?: boolean;
  proofSent?: boolean;
  formSubmitted?: boolean;
}

export const provenFloor = (f: ProofFacts): string | null => {
  if (f.proofSent || f.fichaSent || f.formSubmitted) return "enrollment_in_progress";
  if (f.proposalSent || f.paymentAsked) return "proposal";
  if (f.analysis === "completed") return "analysis_done";
  if (f.analysis === "requested" || f.analysis === "in_progress" || f.transcriptReceived) return "curricular_analysis";
  if (f.gradeSent || f.qualified) return "qualified";
  if (f.teamWrote && f.leadReplied) return "in_service";
  if (f.teamWrote) return "contact_started";
  return null;
};

// the certainty the model gave, read strictly (anything else is "baixa": an answer without it never moves a lead)
export const certaintyOf = (v: unknown): Certainty => {
  const s = String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (s === "alta" || s === "high") return "alta";
  if (s === "media" || s === "medium") return "media";
  return "baixa";
};
