import KbDocument from "../../models/KbDocument";
import Queue from "../../models/Queue";
import Ticket from "../../models/Ticket";
import WhatsappQueue from "../../models/WhatsappQueue";
import AiAgent from "../../models/AiAgent";

// WHAT HAPPENS AFTER A READY FAQ ANSWER (answered without the AI, "Respostas prontas da FAQ"): "responder" keeps the conversation with the agent
// (the default, as always); "transferir" passes it to the team right after the answer (reason "faq"), to the queue of the chosen sector when the
// connection has one; "encerrar" ends the attendance (endByAgent, which never closes a conversation a person of the team took).
export const FAQ_ACTIONS = ["responder", "transferir", "encerrar"] as const;
export type FaqAction = typeof FAQ_ACTIONS[number];
export const FAQ_SECTORS = ["Secretaria", "Financeiro", "Comercial", "Tutoria"] as const;
export type FaqSector = typeof FAQ_SECTORS[number];

export const faqActionOf = (value: unknown): FaqAction => (FAQ_ACTIONS.includes(value as FaqAction) ? (value as FaqAction) : "responder");
export const faqSectorOf = (value: unknown): FaqSector | null => (FAQ_SECTORS.includes(value as FaqSector) ? (value as FaqSector) : null);

// what is saved with a FAQ: "responder" (or an unknown value) stays empty and the sector goes only with "transferir"
export const faqFieldsOf = (action: unknown, sector: unknown): { faqAction: FaqAction | null; faqSector: FaqSector | null } => {
  const a = faqActionOf(action);
  return { faqAction: a === "responder" ? null : a, faqSector: a === "transferir" ? faqSectorOf(sector) : null };
};

const plain = (s: string): string => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// the queue of the sector among the queues of the connection ("Financeiro e cobrança" is the Financeiro); null when there is none
export const sectorQueueFor = async (whatsappId: number | null | undefined, sector: FaqSector | null): Promise<number | null> => {
  if (!whatsappId || !sector) return null;
  const ids = (await WhatsappQueue.findAll({ where: { whatsappId }, attributes: ["queueId"] } as any)).map(l => l.queueId);
  if (!ids.length) return null;
  const queues = await Queue.findAll({ where: { id: ids }, attributes: ["id", "name"], order: [["id", "ASC"]] } as any);
  const found = queues.find(q => plain(q.name).includes(plain(sector)));
  return found ? found.id : null;
};

// the text sent: only "responder" gets the next step of the sale (a question before passing on or saying goodbye would be left unanswered)
export const faqReplyText = (faq: Pick<KbDocument, "content" | "faqAction">, withNext: (text: string) => string): string =>
  faqActionOf(faq.faqAction) === "responder" ? withNext(faq.content) : faq.content;

interface Deps {
  handoff: (ticketId: number, agent: AiAgent, reason: "faq", question?: string, why?: undefined, route?: { queueId?: number | null }) => Promise<unknown>;
  end: (ticketId: number, agent: AiAgent, why?: string | null) => Promise<void>;
}

// called after the answer went out; the functions come from the caller (RunAiAgent), which already holds them
export const runFaqAction = async (ticket: Pick<Ticket, "id" | "whatsappId">, agent: AiAgent, faq: Pick<KbDocument, "title" | "faqAction" | "faqSector">, deps: Deps): Promise<"respondido" | "transferido" | "encerrado"> => {
  const action = faqActionOf(faq.faqAction);
  if (action === "transferir") {
    const queueId = await sectorQueueFor(ticket.whatsappId, faqSectorOf(faq.faqSector)).catch(() => null);
    await deps.handoff(ticket.id, agent, "faq", undefined, undefined, queueId ? { queueId } : undefined);
    return "transferido";
  }
  if (action === "encerrar") {
    await deps.end(ticket.id, agent, `resposta pronta: ${String(faq.title || "").slice(0, 150)}`);
    return "encerrado";
  }
  return "respondido";
};
