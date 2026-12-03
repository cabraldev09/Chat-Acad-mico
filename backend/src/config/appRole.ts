// O PAPEL DO CONTÊINER (APP_ROLE). Um único lugar lê a variável.
//
//   all       (padrão) tudo num processo só, exatamente como sempre foi: API, tela em tempo real, sessões do WhatsApp por QR Code e tarefas de fundo.
//   api       só a API (HTTP, socket.io). Não abre navegador nem sessão QR e não roda tarefa de fundo: o que é do WhatsApp por QR Code vai ao
//             contêiner "whatsapp" pela rede interna (providers/WhatsApp/RemoteProvider.ts).
//   whatsapp  as sessões QR e todas as tarefas de fundo, com um servidor HTTP interno mínimo (nada público). Os avisos de tela vão à API por POST interno.
//
// Valor que não existe vale "all", com aviso. O papel "api" sem um segredo interno válido também volta para "all": é o caminho de hoje e
// nunca deixa a API sem o WhatsApp por causa de um .env incompleto.
export type AppRole = "all" | "api" | "whatsapp";

export const MIN_SECRET_LENGTH = 32;
export interface RoleResolution { role: AppRole; requested: string; warnings: string[]; secretOk: boolean }

const ROLES: AppRole[] = ["all", "api", "whatsapp"];

export const resolveAppRole = (env: Record<string, string | undefined> = process.env): RoleResolution => {
  const requested = String(env.APP_ROLE ?? "").trim().toLowerCase();
  const warnings: string[] = [];
  const secretOk = String(env.INTERNAL_API_SECRET || "").length >= MIN_SECRET_LENGTH;
  if (!requested) return { role: "all", requested: "all", warnings, secretOk };
  if (!ROLES.includes(requested as AppRole)) {
    warnings.push(`APP_ROLE="${requested.slice(0, 20)}" não existe (all, api ou whatsapp): valendo "all".`);
    return { role: "all", requested, warnings, secretOk };
  }
  if (requested === "api" && !secretOk) {
    warnings.push(`APP_ROLE=api pede INTERNAL_API_SECRET com pelo menos ${MIN_SECRET_LENGTH} caracteres: sem ele o papel "api" não fala com o contêiner whatsapp. Valendo "all".`);
    return { role: "all", requested, warnings, secretOk };
  }
  return { role: requested as AppRole, requested, warnings, secretOk };
};

let current: RoleResolution | null = null;
export const roleInfo = (): RoleResolution => {
  if (!current) current = resolveAppRole();
  return current;
};
export const appRole = (): AppRole => roleInfo().role;
// só para os testes: lê a variável de novo
export const resetAppRole = (): void => { current = null; };

// the roles that open the QR sessions and run the background tasks (never "api")
export const startsSessionsAndWorkers = (role: AppRole = appRole()): boolean => role !== "api";
// the roles that answer the public API and the screens' socket (never "whatsapp")
export const servesPublicApi = (role: AppRole = appRole()): boolean => role !== "whatsapp";
// the QR provider of this process is a client of another container
export const usesRemoteProvider = (role: AppRole = appRole()): boolean => role === "api";
