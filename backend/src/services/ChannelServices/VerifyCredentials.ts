import axios from "axios";

import AppError from "../../errors/AppError";

// T02 Conexões: "Verificar" before saving. The administration pastes a token and the system asks the provider right now whether it works, and says in
// Portuguese what is wrong (expired, no permission, wrong number). Nothing is saved and nothing of the token is logged or returned: only the name of the
// number, the page or the bot. The hosts are the fixed ones of each provider (never an address sent by the client).
export type VerifiableChannel = "telegram" | "whatsapp_cloud" | "messenger";
export interface VerifyResult { ok: boolean; name?: string; reason?: string }

// the same address rule as channels/meta.ts (not imported from there: that file opens the database)
const GRAPH = process.env.GRAPH_API_URL || `https://graph.facebook.com${process.env.META_GRAPH_VERSION ? `/${process.env.META_GRAPH_VERSION}` : ""}`;
const TELEGRAM_API = process.env.TELEGRAM_API_URL || "https://api.telegram.org";
const TIMEOUT = 10000;
// no redirect is followed: the token goes only to the address of the provider
const CALL = { timeout: TIMEOUT, maxRedirects: 0 };
// a Meta access token has no space, no line break and no quote: anything else is refused before it goes into a header
const META_TOKEN = /^[A-Za-z0-9|._-]{10,1000}$/;
const BAD_META_TOKEN = "Isso não parece um token da Meta. Copie o token inteiro, sem espaços, direto da Meta.";

const text = (v: unknown, max: number): string => String(v ?? "").trim().slice(0, max);

// what the Graph API says, in words the person can act on
export const graphReason = (err: any): string => {
  const e = err?.response?.data?.error || {};
  const code = Number(e.code);
  const status = Number(err?.response?.status || 0);
  if (code === 190 || status === 401) return "O token venceu ou não vale. Gere um novo na Meta e cole de novo.";
  if (code === 200 || code === 10 || code === 3 || status === 403) return "O token não tem permissão para isso. Confira as permissões do app na Meta.";
  if (code === 100 || code === 33 || status === 404) return "Não achei esse número ou essa página com este token. Confira o identificador.";
  if (code === 4 || code === 17 || code === 80007 || status === 429) return "A Meta pediu para esperar um pouco. Tente de novo em alguns minutos.";
  if (!err?.response) return "Não consegui falar com a Meta agora. Tente de novo.";
  return "A Meta recusou a conferência. Confira os dados e tente de novo.";
};

export const verifyChannel = async (type: string, config: Record<string, unknown>, http = axios): Promise<VerifyResult> => {
  if (type === "telegram") {
    const token = text(config.botToken, 200);
    if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) return { ok: false, reason: "O token do bot tem o formato 123456:ABC... Copie inteiro da conversa com o @BotFather." };
    try {
      const { data } = await http.post(`${TELEGRAM_API}/bot${token}/getMe`, {}, CALL);
      const r = data?.result;
      if (!r) return { ok: false, reason: "O Telegram não reconheceu este token." };
      return { ok: true, name: text(r.first_name || r.username, 80) };
    } catch (err: any) {
      const status = Number(err?.response?.status || 0);
      if (status === 401 || status === 404) return { ok: false, reason: "O Telegram não reconheceu este token. Confira com o @BotFather." };
      return { ok: false, reason: "Não consegui falar com o Telegram agora. Tente de novo." };
    }
  }
  if (type === "whatsapp_cloud") {
    const id = text(config.phoneNumberId, 40);
    const token = text(config.accessToken, 1001);
    if (!/^\d{6,25}$/.test(id)) return { ok: false, reason: "O Phone Number ID tem só números (de 6 a 25). Copie da tela Configuração da API, na Meta." };
    if (!token) return { ok: false, reason: "Cole o token de acesso." };
    if (!META_TOKEN.test(token)) return { ok: false, reason: BAD_META_TOKEN };
    try {
      const { data } = await http.get(`${GRAPH}/${id}`, { params: { fields: "display_phone_number,verified_name" }, headers: { Authorization: `Bearer ${token}` }, ...CALL });
      return { ok: true, name: text(data?.verified_name || data?.display_phone_number, 80) };
    } catch (err) {
      return { ok: false, reason: graphReason(err) };
    }
  }
  if (type === "messenger") {
    const token = text(config.accessToken, 1001);
    if (!token) return { ok: false, reason: "Cole o token de acesso da página." };
    if (!META_TOKEN.test(token)) return { ok: false, reason: BAD_META_TOKEN };
    try {
      const { data } = await http.get(`${GRAPH}/me`, { params: { fields: "name" }, headers: { Authorization: `Bearer ${token}` }, ...CALL });
      return { ok: true, name: text(data?.name, 80) };
    } catch (err) {
      return { ok: false, reason: graphReason(err) };
    }
  }
  throw new AppError("ERR_CHANNEL_NOT_VERIFIABLE", 400);
};
