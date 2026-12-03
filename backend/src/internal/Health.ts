import { roleInfo, usesRemoteProvider } from "../config/appRole";
import { callWhatsapp } from "../providers/WhatsApp/RemoteProvider";
import { apiUrl, whatsappUrl } from "./Bridge";
import { internalSecret } from "./secret";
import type { ServerMemory } from "../services/SystemServices/ServerMemory";

// The "api" container asks the "whatsapp" one if it is there, whether it owns the sessions and how much memory it uses (the Prontidão shows it).
export interface WhatsappHealth { reachable: boolean; leader?: boolean; version?: string; memory?: ServerMemory | null; reason?: string }

export const whatsappHealth = async (): Promise<WhatsappHealth> => {
  try {
    const res = await callWhatsapp(whatsappUrl(), internalSecret(), "health", {}, 4000);
    if (res.status === 401) return { reachable: false, reason: "O segredo interno (INTERNAL_API_SECRET) é diferente nos dois contêineres." };
    if (res.status !== 200 || !res.body?.ok) return { reachable: false, reason: `O contêiner whatsapp respondeu com erro (${res.status}).` };
    return { reachable: true, leader: !!res.body.leader, version: res.body.version, memory: res.body.memory || null };
  } catch (err) {
    return { reachable: false, reason: "O contêiner whatsapp não responde." };
  }
};

// the memory the Prontidão shows: where the browsers run (the whatsapp container in the separated mode, this process otherwise)
export const memoryOfSessions = async (own: () => Promise<ServerMemory>): Promise<ServerMemory | null> => {
  if (!usesRemoteProvider()) return own();
  return (await whatsappHealth()).memory || null;
};

export interface RoleReport { role: string; ok: boolean; detail: string; level: "required" | "recommended" }
export const roleReport = async (): Promise<RoleReport> => {
  const info = roleInfo();
  if (info.warnings.length) return { role: info.role, ok: false, level: "recommended", detail: `${info.warnings[0]}` };
  if (info.role === "all") return { role: "all", ok: true, level: "recommended", detail: "Único (all): a API e o WhatsApp por QR Code rodam no mesmo contêiner, como sempre." };
  if (info.role === "api") {
    const h = await whatsappHealth();
    if (!h.reachable) return { role: "api", ok: false, level: "required", detail: `Separado (api): ${h.reason} Os números QR ficam sem envio e sem mensagens novas até ele voltar. Veja "docker compose logs whatsapp".` };
    if (!h.leader) return { role: "api", ok: false, level: "required", detail: "Separado (api): o contêiner whatsapp responde, mas ainda não assumiu as sessões (outro contêiner pode estar com elas). Os números QR ficam parados até ele assumir." };
    return { role: "api", ok: true, level: "recommended", detail: `Separado (api): o contêiner whatsapp responde e está com as sessões dos números QR${h.version ? ` (versão ${h.version})` : ""}.` };
  }
  return { role: info.role, ok: true, level: "recommended", detail: `Separado (${info.role}). Endereço da API: ${apiUrl()}.` };
};
