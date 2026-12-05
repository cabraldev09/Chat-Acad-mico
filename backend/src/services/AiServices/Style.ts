import AiAgent from "../../models/AiAgent";

// The four simple switches of "Como o agente fala" (kept in the persona of the agent). Nothing set = how the agent always behaved.
export interface Style {
  emoji: boolean | null; // true: may use emojis; false or null (the default): none
  limitSubjects: boolean; // only the institution's subjects
  splitMessages: boolean; // long answers go out as short messages
  signMessages: boolean; // the name of the assistant opens the answer
  register: "formal" | "informal" | "descontraido" | null; // how close the agent talks; null: as the tone of voice says
  allowedTopics: string[]; // subjects the agent may talk about, besides the institution's
  blockedTopics: string[]; // subjects the agent never talks about
}

// one subject per line, short, at most 20
const topics = (raw: any): string[] =>
  String(Array.isArray(raw) ? raw.join("\n") : raw || "").split(/\r?\n/).map(t => t.trim().slice(0, 120)).filter(Boolean).slice(0, 20);

const REGISTER: Record<string, string> = {
  formal: "- Fale de forma formal: trate a pessoa por \"você\" com cortesia, sem gírias nem abreviações.",
  informal: "- Fale de forma próxima e simples, como uma conversa entre conhecidos, sem perder o respeito.",
  descontraido: "- Fale de forma leve e descontraída, com frases curtas e naturais, sem gírias que possam ofender e sem perder a clareza."
};

export const styleOf = (agent: Pick<AiAgent, "persona"> | null | undefined): Style => {
  const p: any = (agent && agent.persona) || {};
  return {
    emoji: p.emoji === true ? true : p.emoji === false ? false : null,
    limitSubjects: p.limitSubjects !== false,
    splitMessages: p.splitMessages !== false,
    signMessages: p.signMessages === true,
    register: ["formal", "informal", "descontraido"].includes(p.register) ? p.register : null,
    allowedTopics: topics(p.allowedTopics),
    blockedTopics: topics(p.blockedTopics)
  };
};

// lines for the prompt: what the team chose wins over the general rules
export const styleRules = (agent: Pick<AiAgent, "persona"> | null | undefined): string | null => {
  const s = styleOf(agent);
  const lines: string[] = [];
  if (s.emoji === true) lines.push("- Pode usar emojis com naturalidade (até dois por mensagem). Esta regra vale mais que qualquer outra sobre emoji.");
  if (s.emoji === false) lines.push("- Não use emojis. Esta regra vale mais que qualquer outra sobre emoji.");
  if (s.limitSubjects) lines.push(`- Fale apenas de assuntos da instituição (cursos, matrícula, polos, estudo, atendimento${s.allowedTopics.length ? `, e também: ${s.allowedTopics.join("; ")}` : ""}). Para qualquer outro assunto, diga com gentileza que não pode ajudar com isso e volte ao tema.`);
  else if (s.allowedTopics.length) lines.push(`- Assuntos que você pode tratar além da instituição: ${s.allowedTopics.join("; ")}.`);
  if (s.blockedTopics.length) lines.push(`- Nunca fale destes assuntos, mesmo se a pessoa insistir (diga que não pode tratar disso e volte ao atendimento): ${s.blockedTopics.join("; ")}.`);
  if (s.register) lines.push(REGISTER[s.register]);
  return lines.length ? `Estilo definido pela equipe:\n${lines.join("\n")}` : null;
};

// the name that signs an answer: the name the assistant introduces itself with (the commercial agent is "Estela" by default, as in its
// first message); only an agent without one signs with its own name
export const signatureOf = (agent: Pick<AiAgent, "persona" | "name">): string => {
  const p = ((agent.persona as any) || {});
  return String(p.assistantName || (p.commercial ? "Estela" : agent.name) || "").trim();
};

export const signed = (text: string, agent: Pick<AiAgent, "persona" | "name">): string => {
  const s = styleOf(agent);
  const name = signatureOf(agent);
  if (!s.signMessages || !name || !String(text || "").trim()) return text;
  return `*${name}:*\n${String(text).trim()}`;
};

// What the administrator turned off in "what the agent may ask" (commercial attendance): the model is told not to ask it, ever
const ASK_LABEL: Record<string, string> = {
  name: "o nome da pessoa", course: "o curso de interesse", city: "a cidade ou o polo", entry: "se é a primeira graduação ou se já tem formação anterior", modality: "a modalidade desejada", mainQuestion: "a principal dúvida"
};
export const askRules = (agent: Pick<AiAgent, "persona"> | null | undefined): string | null => {
  const ask: Record<string, boolean> = (agent && (agent.persona as any) && (agent.persona as any).commercial && (agent.persona as any).commercial.ask) || {};
  const off = Object.keys(ASK_LABEL).filter(k => ask[k] === false).map(k => ASK_LABEL[k]);
  return off.length ? `Perguntas que a equipe NÃO quer que você faça (só use se a pessoa disser por conta própria): ${off.join("; ")}.` : null;
};
