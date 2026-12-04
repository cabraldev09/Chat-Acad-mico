// Ao conectar um número por QR Code, o WhatsApp reenvia reações antigas. Só uma reação de
// agora pode mudar a lista de conversas (prévia, hora e não lidas) e disparar fluxos.
const FRESH_MS = 10 * 60 * 1000;

export const isFreshReaction = (at: Date | null | undefined, now: number = Date.now()): boolean => {
  if (!at) return true;
  const t = at.getTime();
  if (!Number.isFinite(t)) return true;
  return now - t <= FRESH_MS;
};
