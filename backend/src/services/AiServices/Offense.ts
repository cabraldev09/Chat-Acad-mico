import Ticket from "../../models/Ticket";
import { offenseLimitOf } from "./AgentOptions";

// OFFENSES OF THE PERSON IN THE CONVERSATION: a short list of insults and swear words, matched as whole words, without accents and case. Only
// the number is kept (Ticket.aiOffenses), never the text. Before the limit of the agent (Comportamentos, 2 by default) the AI answers as usual
// with one more rule in the prompt; at the limit the conversation goes to the team (reason "ofensas") and the agent stops.
const TERMS = [
  "idiota", "imbecil", "burro", "burra", "otario", "otaria", "babaca", "cretino", "cretina", "estupido", "estupida", "retardado", "retardada",
  "palhaco", "palhaca", "vagabundo", "vagabunda", "safado", "safada", "canalha", "desgraca", "desgracado", "desgracada", "arrombado", "arrombada",
  "cuzao", "corno", "merda", "porra", "caralho", "puta", "puto", "fdp", "pqp", "vsf", "vtnc", "tnc", "foda se", "fodase", "filho da puta",
  "filha da puta", "tomar no cu", "vai se foder", "vai se ferrar", "bosta"
];

const plain = (s: string): string => ` ${String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

export const isOffensive = (text: string): boolean => {
  const t = plain(text);
  return t.trim().length > 0 && TERMS.some(term => t.includes(` ${term} `));
};

export const OFFENSE_RULE = "A pessoa usou palavras ofensivas. Responda com respeito e calma, sem repetir as palavras dela e sem dar lição de moral, e mantenha a conversa no assunto do atendimento.";

// counts the message when it is offensive; `reached`: the agent hands over now
export const handleOffense = async (ticket: Pick<Ticket, "aiOffenses" | "update">, persona: any, text: string): Promise<{ offended: boolean; reached: boolean; rule: string | null }> => {
  if (!isOffensive(text)) return { offended: false, reached: false, rule: null };
  const count = (Number(ticket.aiOffenses) || 0) + 1;
  await ticket.update({ aiOffenses: count } as any);
  const limit = offenseLimitOf(persona);
  return { offended: true, reached: limit > 0 && count >= limit, rule: OFFENSE_RULE };
};
