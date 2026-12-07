// A2 "Conexão caiu": which triggers should speak now about a connection (pure; services/FlowServices/ConnectionDown.ts sends the notices)
export const DOWN_STATUSES = ["DISCONNECTED", "TIMEOUT"];

// the minutes of the trigger: from 2 to 120, else 5
export const downMinutes = (raw: unknown): number => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 2 && n <= 120 ? n : 5;
};

export const dueFor = <T extends { id: number; config: Record<string, any> }>(w: { id: number; status: string; statusSince: Date | string | null }, triggers: T[], now = Date.now()): T[] => {
  if (!DOWN_STATUSES.includes(String(w.status)) || !w.statusSince) return [];
  const down = (now - new Date(w.statusSince).getTime()) / 60000;
  return triggers.filter(t => (!t.config.whatsappId || Number(t.config.whatsappId) === Number(w.id)) && down >= downMinutes(t.config.minutes));
};
