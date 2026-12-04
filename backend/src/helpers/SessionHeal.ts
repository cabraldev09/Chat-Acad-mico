// Quando a página de um número QR precisa do reparo: conectada sem o "ready", ou já pronta mas sem as
// ferramentas do whatsapp-web.js (o WhatsApp Web recarregou a página e a nova injeção não terminou).
// Sem as ferramentas, nada é lido nem enviado, mesmo com a página em CONNECTED.
export interface HealInput { state: string | null; ready: boolean; injected: boolean | null; starting: boolean }

export const needsHeal = ({ state, ready, injected, starting }: HealInput): boolean => {
  if (state !== "CONNECTED" || starting) return false;
  if (!ready) return true;
  return injected === false;
};

// O erro que o envio dá quando a página perdeu as ferramentas: o WhatsApp não recebeu nada,
// então é uma recusa (pode tentar de novo), não um envio incerto.
const MISSING = /Cannot read properties of undefined \(reading '(getChat|getChats|sendMessage|getMessageModel|getChatModel)'\)/;
export const isMissingHelpers = (err: unknown): boolean => {
  if (!err) return false;
  return MISSING.test(String((err as Error)?.message || err));
};
