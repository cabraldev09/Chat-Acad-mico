// A lista de conversas de um número QR espelha o WhatsApp do celular: a hora de cada conversa é a última atividade que o
// WhatsApp dá para ela. Uma hora nossa mais nova que essa (por exemplo, a de uma reação antiga reenviada ao conectar) é
// corrigida, a não ser que tenha sido escrita depois da leitura do celular (um envio que acabou de sair) ou seja uma
// reação de agora (menos de 10 minutos).
const SAME_MS = 60000;
const FRESH_REACTION_MS = 10 * 60000;

export interface TimeFixInput {
  lastMessageAt: number | null;
  lastMessageType: string | null;
  chatTime: number;
  readAt: number;
}

export const needsTimeFix = ({ lastMessageAt, lastMessageType, chatTime, readAt }: TimeFixInput): boolean => {
  if (!lastMessageAt || !chatTime) return false;
  if (lastMessageAt >= readAt) return false;
  if (lastMessageAt - chatTime <= SAME_MS) return false;
  if (lastMessageType === "reaction" && readAt - lastMessageAt < FRESH_REACTION_MS) return false;
  return true;
};
