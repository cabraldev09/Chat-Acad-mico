// The suggestion of the copilot comes as two parts: first the next step the model decided by reading the conversation ("PASSO: ..."),
// then the message for the consultant. The step is shown beside the suggestion; only the message goes to the message box.
const STEP_LINE = /^\s*\**\s*(?:pr[oó]ximo\s+)?passo\s*\**\s*[:\-–]\s*(.+?)\s*\**\s*$/i;
const MESSAGE_LABEL = /^\s*\**\s*mensagem\s*\**\s*[:\-–]\s*/i;

export const splitNextStep = (raw: string): { step: string | null; text: string } => {
  const lines = String(raw || "").replace(/\r/g, "").split("\n");
  let step: string | null = null;
  const first = lines.findIndex(l => l.trim());
  if (first >= 0) {
    const m = lines[first].match(STEP_LINE);
    if (m) {
      step = m[1].replace(/[*_`]/g, "").replace(/[.;]+$/, "").trim().slice(0, 120) || null;
      lines.splice(first, 1);
    }
  }
  const text = lines.join("\n").replace(MESSAGE_LABEL, "").trim();
  return { step, text };
};

export const NEXT_STEP_RULE =
  "Antes de escrever, leia a conversa inteira e decida qual é o PRÓXIMO PASSO real com esta pessoa (o que falta para ela avançar até a matrícula), " +
  "mesmo que seja diferente da etapa que o sistema detectou. Responda em duas partes: na PRIMEIRA linha, \"PASSO: \" seguido do próximo passo em até 8 palavras " +
  "(por exemplo \"PASSO: enviar a simulação da bolsa\"); a partir da SEGUNDA linha, só a mensagem que o consultor vai enviar.";
