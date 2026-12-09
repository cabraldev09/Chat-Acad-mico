import { getAppTz } from "../../helpers/AppTime";
import { ImportAnswer, OPEN_STAGES } from "./Kinds";

// WHAT THE CODE SEES IN A COPIED CONVERSATION, to correct what the model answers. The model reads text with no dates and no files, and the
// cheapest model of the key makes mistakes the facts catch: a proposal sent as a PDF ("in_service" becomes "proposal"), "sem resposta" when the
// client spoke last (that is a lead waiting for the team), a lead moved forward when nobody of the team ever answered. Pure: no database here.

export interface FactMessage { body?: string | null; fromMe: boolean | number | string; mediaType?: string | null; createdAt?: Date | string; authorUserId?: number | null }
export interface ConversationFacts {
  teamWrote: boolean;
  // the client wrote after a person of the team had written (they are talking)
  leadReplied: boolean;
  lastFrom: "lead" | "team" | null;
  quietDays: number;
  firstAt: Date | null;
  lastAt: Date | null;
  gradeSent: boolean;
  proposalSent: boolean;
  fichaSent: boolean;
  paymentAsked: boolean;
  proofSent: boolean;
}
type OpenStage = typeof OPEN_STAGES[number];

// a lead still deciding with the consultant's last word, quiet for these days, stopped answering (the same rule of "Parados")
const STALLED_DAYS = Number(process.env.READING_STALLED_DAYS || 7);
const plain = (s: string): string => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const isMine = (v: FactMessage["fromMe"]): boolean => v === true || v === 1 || v === "1" || v === "t" || v === "true";
const isFile = (m: FactMessage): boolean => ["document", "image", "video"].includes(String(m.mediaType || ""));
// a message the system sent by itself (the bot mark at the start, or the author 0) is not the team talking
const byPerson = (m: FactMessage): boolean => isMine(m.fromMe) && m.authorUserId !== 0 && !/^[‎‏]/.test(String(m.body || ""));
const GRADE = /matriz curricular|grade (do curso|curricular)|\bgrade\b[^\n]*\.pdf|\bmatriz\b[^\n]*\.pdf/;
const PROPOSAL_FILE = /\bproposta\b/;

export const conversationFacts = (msgs: FactMessage[], now: Date = new Date()): ConversationFacts => {
  const f: ConversationFacts = { teamWrote: false, leadReplied: false, lastFrom: null, quietDays: 0, firstAt: null, lastAt: null, gradeSent: false, proposalSent: false, fichaSent: false, paymentAsked: false, proofSent: false };
  for (const m of msgs) {
    const text = plain(String(m.body || ""));
    if (!text.trim() && !m.mediaType) continue;
    const at = m.createdAt ? new Date(m.createdAt) : null;
    if (at && !Number.isNaN(at.getTime())) {
      if (!f.firstAt || at < f.firstAt) f.firstAt = at;
      if (!f.lastAt || at >= f.lastAt) { f.lastAt = at; f.lastFrom = isMine(m.fromMe) ? "team" : "lead"; }
    }
    if (!isMine(m.fromMe) && f.teamWrote) f.leadReplied = true;
    if (isMine(m.fromMe)) {
      if (byPerson(m)) f.teamWrote = true;
      if (GRADE.test(text) || (m.mediaType === "document" && /\b(grade|matriz)\b/.test(text))) f.gradeSent = true;
      // a proposal counts when it went as a file (the sentence "vou te mandar a proposta" alone is a promise)
      if (PROPOSAL_FILE.test(text) && (m.mediaType === "document" || /\.pdf\b/.test(text))) f.proposalSent = true;
      if (/ficha de matricula/.test(text)) f.fichaSent = true;
      if (/\b(pix|boleto)\b/.test(text) && /taxa|matricula|copia e cola/.test(text)) f.paymentAsked = true;
    } else if (f.paymentAsked && (isFile(m) || /\b(pix feito|paguei|pago|comprovante|transferi)\b/.test(text))) {
      // what the client sends after the fee was asked: the proof of payment (the file is not read here)
      f.proofSent = true;
    }
  }
  if (f.lastAt) f.quietDays = Math.max(0, Math.floor((now.getTime() - f.lastAt.getTime()) / 864e5));
  return f;
};

// the lowest stage the facts prove: what was really done in the conversation (or recorded in the system) is never undone by the model
export const stageFloor = (f: ConversationFacts, recorded: { proposalSent?: boolean; formSubmitted?: boolean } = {}): OpenStage | null => {
  if (f.proofSent || f.fichaSent || recorded.formSubmitted) return "enrollment_in_progress";
  // the fee by Pix or boleto is told with the proposal (the closing starts with the form or the proof of payment)
  if (f.proposalSent || f.paymentAsked || recorded.proposalSent) return "proposal";
  if (f.gradeSent) return "qualified";
  if (f.teamWrote) return "contact_started";
  return null;
};

const rank = (s: string | null): number => (s ? OPEN_STAGES.indexOf(s as OpenStage) : -1);

export const reconcileAnswer = (a: ImportAnswer, f: ConversationFacts, floor: OpenStage | null): ImportAnswer => {
  if (!a.isLead || a.situation === "matriculado" || a.situation === "desistiu") return a;
  let situation = a.situation;
  // "stopped answering" needs the team's last word and days of silence: the client speaking last is waiting for the team; a few days is
  // still deciding; nobody of the team ever wrote is a lead nobody answered
  if (situation === "sem_resposta" && (!f.teamWrote || f.lastFrom === "lead" || f.quietDays < STALLED_DAYS)) situation = "em_andamento";
  if (situation !== "em_andamento") return { ...a, situation, stage: null };
  // nobody of the team ever answered: the lead stays where it is (the first column), whatever the model says
  if (!f.teamWrote) return { ...a, situation, stage: null };
  const stage = rank(a.stage) >= rank(floor) ? (a.stage || floor) : floor;
  return { ...a, situation, stage };
};

// a file of the conversation as the model sees it: the kind, never the name (a file is often named after the person)
export const mediaLine = (m: FactMessage): string | null => {
  const type = String(m.mediaType || "");
  if (type === "image" || type === "video") return type === "image" ? "[enviou uma imagem]" : "[enviou um vídeo]";
  if (type !== "document") return null;
  const name = plain(String(m.body || ""));
  if (/\bproposta\b/.test(name)) return "[enviou um PDF: proposta]";
  if (/\b(grade|matriz)\b/.test(name)) return "[enviou um PDF: grade do curso]";
  return "[enviou um documento]";
};

const day = (d: Date): string => d.toLocaleDateString("pt-BR", { timeZone: getAppTz(), day: "2-digit", month: "2-digit", year: "numeric" });

// what the model can not see in the text: the dates, who spoke last and what was sent. No name, no number of the person.
export const factsHeader = (f: ConversationFacts): string => {
  if (!f.firstAt || !f.lastAt) return "";
  const sent = [f.gradeSent && "a grade do curso", f.proposalSent && "a proposta em PDF", f.fichaSent && "a ficha de matrícula", f.paymentAsked && "a taxa de matrícula (Pix ou boleto)"].filter(Boolean);
  const who = f.lastFrom === "team" ? "do consultor" : "do contato";
  const lines = [
    `Fatos do sistema: a conversa vai de ${day(f.firstAt)} a ${day(f.lastAt)}; a última mensagem é ${who}, há ${f.quietDays} ${f.quietDays === 1 ? "dia" : "dias"}.`,
    f.teamWrote ? (sent.length ? `O consultor já enviou: ${sent.join(", ")}.` : "") : "Ninguém da equipe respondeu esta conversa.",
    f.proofSent ? "Depois da taxa, o contato enviou um arquivo ou disse que pagou." : ""
  ].filter(Boolean);
  return `${lines.join(" ")}\n\n`;
};

// the column of a stage key when the funnel has no column for it: the nearest one BEFORE it that exists (never a later one: the lead is
// never put further than the conversation shows)
export const nearestStageKey = (key: string, has: (k: string) => boolean): OpenStage | null => {
  const i = OPEN_STAGES.indexOf(key as OpenStage);
  for (let j = i; j >= 0; j -= 1) if (has(OPEN_STAGES[j])) return OPEN_STAGES[j];
  return null;
};
