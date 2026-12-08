// Pure policy functions shared by the live agent, tester and reminder worker.
export const boundedInt = (value: unknown, fallback: number, min: number, max: number): number => {
  const n = Number(value);
  return value === undefined || value === null || value === "" || !Number.isFinite(n)
    ? fallback : Math.min(max, Math.max(min, Math.floor(n)));
};

const DEFAULT_FOLLOW_UP = "Posso continuar te ajudando com sua matrícula?";
export const MAX_FOLLOW_UPS = 3;
const followStep = (raw: any, fallbackMinutes: number) => ({
  minutes: boundedInt(raw?.minutes, fallbackMinutes, 5, 1380),
  message: String(raw?.message || DEFAULT_FOLLOW_UP).trim().slice(0, 600) || DEFAULT_FOLLOW_UP
});

// The retakes when the lead stops answering: up to three, each with its own wait (counted from the last message sent) and text. The first one is
// also kept as "minutes" and "message", the shape agents saved before the cadence existed.
export const followUpOf = (persona: any = {}) => {
  const f = persona?.followUp || {};
  const steps: Array<{ minutes: number; message: string }> = (Array.isArray(f.steps) && f.steps.length ? f.steps.slice(0, MAX_FOLLOW_UPS) : [f]).map((s: any) => followStep(s, 30));
  return {
    enabled: f.enabled === true,
    minutes: steps[0].minutes,
    message: steps[0].message,
    steps,
    // after the last retake without an answer: "nada" (the conversation waits) or "equipe" (a person takes it)
    afterLast: f.afterLast === "equipe" || f.afterLast === "encerrar" ? f.afterLast : "nada"
  };
};

export const policyOf = (persona: any = {}) => ({
  guideSale: persona?.guideSale !== false,
  readyAnswers: persona?.readyAnswers === true,
  simulateScholarship: persona?.simulateScholarship === true,
  followUp: followUpOf(persona)
});

const normalize = (text: string) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.!?]+$/g, "").trim();

export const wantsToStop = (text: string): boolean =>
  /^(pare|parar|stop|sair|cancelar|nao tenho interesse|sem interesse|nao quero|nao me chame mais|nao me mande mais mensagens)$/.test(normalize(text)) ||
  /\b(nao (?:quero|desejo) (?:mais )?(?:receber|que (?:me )?(?:mande|envie))|pare de (?:me )?(?:mandar|enviar))\b/.test(normalize(text));

export const nextQuestion = (missing: Array<{ key: string; label: string }>): string => {
  const slot = missing[0];
  if (!slot) return "Quer que um consultor prepare sua proposta de matrícula?";
  const questions: Record<string, string> = {
    nome: "Como posso te chamar?", cidade: "Em qual cidade você quer estudar?",
    curso: "Qual curso você quer fazer?", modalidade: "Você prefere EAD ou semipresencial?",
    forma_ingresso: "Você vai ingressar pelo vestibular, ENEM, transferência ou segunda graduação?"
  };
  return questions[slot.key] || `Pode me informar ${slot.label.toLowerCase()}?`;
};

export const withNextStep = (text: string, missing: Array<{ key: string; label: string }>, enabled: boolean): string => {
  const clean = text.trim();
  if (!clean || !enabled || clean.includes("?") || /\[(HANDOFF|DESCONHECIDO)\]/.test(clean)) return clean;
  return `${clean}\n\n${nextQuestion(missing)}`;
};

export const usageCounts = (u: any = {}) => {
  const cacheRead = u.cache_read_input_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  return {
    // Anthropic input_tokens excludes cache reads/writes; OpenAI prompt_tokens includes them.
    input: u.prompt_tokens ?? ((u.input_tokens || 0) + cacheRead + cacheWrite),
    output: u.output_tokens ?? u.completion_tokens ?? 0,
    cacheRead, cacheWrite
  };
};

// "sent" retakes already went out since the lead last wrote; the next one is due "minutes" after the last message sent, all within 23 hours of the
// lead's last message (the window of the channel)
export const reminderIsDue = (p: {
  enabled: boolean; minutes: number; now: number; lastInbound: number; lastOutbound: number;
  sent: number; total: number; active: boolean; assigned: boolean; closed: boolean; optedOut: boolean;
}): boolean => p.enabled && p.active && !p.assigned && !p.closed && !p.optedOut && p.sent < p.total &&
  p.lastInbound > 0 && p.lastOutbound >= p.lastInbound && p.lastOutbound <= p.now &&
  p.now - p.lastOutbound >= p.minutes * 60000 && p.now - p.lastInbound < 23 * 3600000;
