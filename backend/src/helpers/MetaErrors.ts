// The codes the WhatsApp Cloud API sends most often when a message fails, in plain Portuguese: what happened and what to do.
// Used in the note of the conversation and on the failed bubble (Message.failReason). An unknown code keeps the text of the Meta.
export interface MetaErrorText {
  text: string;
  action: string;
}

const TEXTS: Record<number, MetaErrorText> = {
  131047: { text: "Passaram mais de 24 horas desde a última mensagem da pessoa.", action: "Envie um modelo aprovado para reabrir a conversa." },
  131026: { text: "A mensagem não chegou. O número pode não ter WhatsApp ou estar com o app desatualizado.", action: "Confira o número com a pessoa ou use outro canal." },
  131049: { text: "A Meta preferiu não entregar esta mensagem para não cansar a pessoa.", action: "Espere alguns dias antes de mandar outro modelo de marketing." },
  131051: { text: "O WhatsApp oficial não aceita este tipo de mensagem.", action: "Envie em texto, imagem, vídeo, áudio ou PDF." },
  132000: { text: "A quantidade de campos não bate com o modelo.", action: "Confira os campos do modelo e envie de novo." },
  132001: { text: "O modelo não existe neste idioma ou ainda não foi aprovado.", action: "Confira o nome e o idioma do modelo na Meta." },
  132012: { text: "Um campo do modelo está no formato errado.", action: "Confira cada campo do modelo (texto, imagem ou link)." },
  132018: { text: "Um campo do modelo tem texto que a Meta não aceita (quebra de linha ou espaços demais).", action: "Revise o texto dos campos do modelo." },
  135000: { text: "A Meta recusou a mensagem sem dizer o motivo.", action: "Tente de novo em alguns minutos. Se continuar, fale com o suporte." },
  130472: { text: "O número da pessoa está num teste da Meta que limita mensagens de marketing.", action: "Fale com ela por outro canal ou outro tipo de modelo." },
  131056: { text: "Foram muitas mensagens para o mesmo número em pouco tempo.", action: "Espere alguns minutos antes de enviar de novo." },
  133010: { text: "O número do WhatsApp oficial não está registrado na Meta.", action: "Termine o registro do número em Conexões." },
  131042: { text: "A conta da Meta está com problema na forma de pagamento.", action: "Confira o pagamento no Gerenciador de Negócios da Meta." },
  130497: { text: "A Meta não deixa enviar este tipo de mensagem para o país da pessoa.", action: "Fale com ela por outro canal." }
};

export const META_ERROR_CODES: number[] = Object.keys(TEXTS).map(Number);

export const explainMetaError = (code: unknown): MetaErrorText | null => {
  const n = Number(code);
  return Number.isInteger(n) && n > 0 ? TEXTS[n] || null : null;
};

// one line for the bubble: what happened and what to do
export const metaErrorLine = (code: unknown): string | null => {
  const e = explainMetaError(code);
  return e ? `${e.text} ${e.action}` : null;
};

// the line of the note of the conversation (AutomationTrace) when the Meta did not deliver a message
export const metaFailureNote = (code: number, metaText: string): string =>
  `a Meta não entregou a mensagem: ${metaErrorLine(code) || metaText || "erro"} (código ${code || "?"})`;
