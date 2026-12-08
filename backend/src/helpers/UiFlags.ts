import Setting from "../models/Setting";

// As telas novas (ESP-025, docs/UI-V2.md) nascem atrás de uma chave por empresa, desligada por padrão. Cada chave de tela entra junto com o PR da tela (menu, boas-vindas, caixa de atendimento e conexões hoje). Cada chave é uma configuração com o
// valor "true" ou "false" (qualquer outro valor é recusado) e só o administrador do sistema a altera (SettingController).
// ui_v2 liga todas as telas novas de uma vez; as outras ligam uma tela cada.
export const UI_FLAG_KEYS = ["ui_v2", "ui_v2_menu", "ui_v2_boasvindas", "ui_v2_caixa", "ui_v2_conexoes", "ui_v2_automacoes", "ui_v2_config", "ui_v2_boletos", "ui_v2_dashboard", "ui_v2_agentes", "ui_v2_revenda"] as const;

export const isUiFlagKey = (key: string): boolean => (UI_FLAG_KEYS as readonly string[]).includes(key);

// só o texto exato "true" ou "false" (um booleano do JSON, "1", "sim" ou vazio não valem)
export const validUiFlagValue = (value: unknown): boolean => value === "true" || value === "false";

export interface UiFlags { all: boolean; menu: boolean; boasvindas: boolean; caixa: boolean; conexoes: boolean; automacoes: boolean; config: boolean; boletos: boolean; dashboard: boolean; agentes: boolean; revenda: boolean }

// sem linha na tabela (ou com um valor estranho) a chave está DESLIGADA
export const uiFlagsFrom = (rows: Array<{ key: string; value: string | null }>): UiFlags => {
  const on = (key: string): boolean => rows.some(r => r.key === key && r.value === "true");
  // the new screen of the AI agents is the default: only the exact text "false" turns it off
  const notOff = (key: string): boolean => !rows.some(r => r.key === key && r.value === "false");
  return { all: on("ui_v2"), menu: on("ui_v2_menu"), boasvindas: on("ui_v2_boasvindas"), caixa: on("ui_v2_caixa"), conexoes: on("ui_v2_conexoes"), automacoes: on("ui_v2_automacoes"), config: on("ui_v2_config"), boletos: on("ui_v2_boletos"), dashboard: on("ui_v2_dashboard"), agentes: notOff("ui_v2_agentes"), revenda: on("ui_v2_revenda") };
};

// o que GET /company/public devolve (sem login): só estes booleanos, nada de outra configuração
export const readUiFlags = async (): Promise<UiFlags> => uiFlagsFrom(await Setting.findAll({ where: { key: [...UI_FLAG_KEYS] } as any, attributes: ["key", "value"] }));
