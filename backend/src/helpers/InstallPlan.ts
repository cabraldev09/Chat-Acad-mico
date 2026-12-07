import { getSetting } from "./AppSettings";
import { logger } from "../utils/logger";

// O PLANO DA INSTALAÇÃO E OS MÓDULOS (docs/PLANOS.md). Cada instalação vem com um plano (INSTALL_PLAN, no ambiente do servidor; ausente =
// "completo"). O plano diz quais módulos já vêm LIGADOS: enquanto o administrador nunca salvou a chave de um módulo, vale o plano; depois que
// ele salvou (ligado ou desligado), vale o que ele salvou. O plano não esconde nem trava um módulo: só decide o padrão.
// Fora do plano, de propósito: chaves que enviam mensagem aos alunos ou dependem de texto jurídico (billets_templates_enabled,
// finance_consent_in_form, nps_enabled, crm_queue_mode) continuam com o padrão delas.

// O catálogo dos módulos: uma área nova entra com uma linha (id, nome, a chave de Configurações que a liga e o que ela faz).
export interface InstallModule { id: string; label: string; setting: string; description: string }
export const MODULES: InstallModule[] = [
  { id: "boletos", label: "Boletos dos alunos", setting: "billets_enabled", description: "A tela Boletos: importar a situação e os PDFs, conferir e montar lotes; nada sai sem um lote aprovado." }
];

// Os planos (ESP-022, em escrita: planos vendidos, sem áreas avulsas). Cada plano diz:
// - modules: quais módulos vêm ligados ("all" = todos os do catálogo, inclusive os que entrarem depois);
// - limits: os limites de uso (null ou ausente = sem limite; 0 = o plano não inclui). Chaves: users, polos, qr, official (números oficiais
//   da Meta) e aiCredits (respostas de IA por mês). OS NÚMEROS DOS PLANOS FICAM AQUI E SÓ AQUI: são os da tabela do site (provisórios até o
//   dono confirmar). Quem fornece o sistema troca sem versão nova com PLAN_LIMITS no .env (JSON, ex.: {"polo":{"users":8}}); as variáveis
//   MAX_* de uma instalação (helpers/Plan) valem por cima.
// A instalação sem INSTALL_PLAN continua "completo", sem limite (é a do dono: docs/PLANOS.md).
export interface InstallPlanDef { label: string; modules: "all" | string[]; limits?: Record<string, number | null>; provisional?: boolean }
export const PLANS: Record<string, InstallPlanDef> = {
  completo: { label: "Completo", modules: "all", limits: {} },
  captacao: { label: "Captação", modules: ["boletos"], limits: { users: 3, polos: 1, qr: 1, official: 0, aiCredits: 1500 }, provisional: true },
  polo: { label: "Polo", modules: ["boletos"], limits: { users: 6, polos: 3, qr: 1, official: 1, aiCredits: 5000 }, provisional: true },
  rede: { label: "Rede", modules: "all", limits: { users: 12, polos: 10, qr: 2, official: 2, aiCredits: 15000 }, provisional: true },
  // "sob medida": no limit of its own (agreed in the contract)
  gestao: { label: "Gestão Completa", modules: "all", limits: { users: null, polos: null, qr: null, official: null, aiCredits: null }, provisional: true }
};
export const DEFAULT_PLAN = "completo";

// O estado da instalação: "ativo", ou "teste" (o teste grátis, liberado à mão) com a data de fim, de INSTALL_TRIAL_ENDS (AAAA-MM-DD).
// O acesso parcial do teste = o plano escolhido para ele (INSTALL_PLAN). SÓ O FORMATO: nada bloqueia no fim do teste ainda.
export type InstallStatus = "ativo" | "teste";
export interface CurrentPlan { id: string; label: string; known: boolean; modules: string[]; limits: Record<string, number | null>; status: InstallStatus; trialEndsAt: string | null }
const trialEndOf = (raw: string | undefined): string | null => {
  const v = String(raw || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) return null;
  return v;
};
const cleanLimits = (limits: Record<string, number | null> | undefined): Record<string, number | null> =>
  Object.fromEntries(Object.entries(limits || {}).map(([k, v]) => [k, typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null]));

let warnedLimits = "";
// PLAN_LIMITS: the numbers of a plan changed by the reseller without a new version; a broken JSON changes nothing (and says so)
const overriddenLimits = (id: string): Record<string, number | null> => {
  const raw = String(process.env.PLAN_LIMITS || "").trim();
  if (!raw) return {};
  try {
    const all = JSON.parse(raw);
    return all && typeof all[id] === "object" && all[id] ? all[id] : {};
  } catch (e) {
    if (warnedLimits !== raw) logger.warn("PLAN_LIMITS não é um JSON válido: valem os limites do plano");
    warnedLimits = raw;
    return {};
  }
};

let warned = "";
// the plan of this installation; a name that is not in PLANS (a typo) turns no module on by default, and says so (never "everything")
export const currentPlan = (raw: string | undefined = process.env.INSTALL_PLAN, trialRaw: string | undefined = process.env.INSTALL_TRIAL_ENDS): CurrentPlan => {
  const id = String(raw || "").trim().toLowerCase().slice(0, 40) || DEFAULT_PLAN;
  const trialEndsAt = trialEndOf(trialRaw);
  const status: InstallStatus = trialEndsAt ? "teste" : "ativo";
  const def = Object.prototype.hasOwnProperty.call(PLANS, id) ? PLANS[id] : null;
  if (!def) {
    if (warned !== id) logger.warn(`INSTALL_PLAN "${id}" não existe: nenhum módulo vem ligado pelo plano (planos: ${Object.keys(PLANS).join(", ")})`);
    warned = id;
    return { id, label: id, known: false, modules: [], limits: {}, status, trialEndsAt };
  }
  const ids = MODULES.map(m => m.id);
  return { id, label: def.label, known: true, modules: def.modules === "all" ? ids : def.modules.filter(m => ids.includes(m)), limits: cleanLimits({ ...def.limits, ...overriddenLimits(id) }), status, trialEndsAt };
};

export const moduleOfSetting = (setting: string): InstallModule | undefined => MODULES.find(m => m.setting === setting);

// the state of a module: the saved value when the administrator saved one ("true"/"false"); otherwise the plan
export type ModuleSource = "salvo" | "plano";
export const moduleSwitch = async (m: InstallModule, plan: CurrentPlan = currentPlan()): Promise<{ on: boolean; source: ModuleSource }> => {
  const raw = String(await getSetting(m.setting, "")).trim();
  if (raw === "true" || raw === "false") return { on: raw === "true", source: "salvo" };
  return { on: plan.modules.includes(m.id), source: "plano" };
};

export const installModules = async () => {
  const plan = currentPlan();
  const modules = await Promise.all(
    MODULES.map(async m => ({ id: m.id, label: m.label, description: m.description, setting: m.setting, inPlan: plan.modules.includes(m.id), ...(await moduleSwitch(m, plan)) }))
  );
  return {
    plan: { id: plan.id, label: plan.label, known: plan.known, status: plan.status, trialEndsAt: plan.trialEndsAt, limits: plan.limits },
    plans: Object.entries(PLANS).map(([id, p]) => ({ id, label: p.label })),
    modules
  };
};
