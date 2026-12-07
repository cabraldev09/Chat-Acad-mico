// T16: o que a área da revenda diz sobre cada cliente (sem tela, testado à parte)
const PLANS = { basico: "Básico", completo: "Completo" };
export const planName = (p) => PLANS[p] || p || "—";

export const situationOf = (c) => {
  if (c.estado === "suspenso") return { id: "suspenso", text: "Suspenso", tone: "muted" };
  if (c.saude === "ok") return { id: "no-ar", text: "No ar", tone: "won" };
  return { id: "fora", text: "Fora do ar", tone: "lost" };
};

// o pedido ainda sem resultado de um cliente (o servidor executa em até um minuto)
const ACTIONS = { criar: "criação", suspender: "suspensão", reativar: "reativação" };
export const pendingOf = (pedidos, cliente) => (pedidos || []).find((p) => p.cliente === cliente && !p.resultado) || null;
export const pendingText = (p) => (p ? `Pedido de ${ACTIONS[p.acao] || p.acao} em andamento` : "");

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const filterClients = (list, { query = "", situation = "", plan = "" } = {}) =>
  (list || []).filter((c) =>
    (!query.trim() || fold(`${c.cliente} ${c.dominio}`).includes(fold(query.trim()))) &&
    (!situation || situationOf(c).id === situation) &&
    (!plan || c.plano === plan));

export const number = (v) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("pt-BR"));
export const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// o mês fechado mais recente (o das faturas)
export const lastMonth = (now = new Date()) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)); return d.toISOString().slice(0, 7); };
export const monthLabel = (m) => `${m.slice(5)}/${m.slice(0, 4)}`;

// o nome curto vira o endereço: as mesmas regras do servidor (deploy/tenants/lib.sh), mais o que já existe ou está sendo criado
const RESERVED = ["api", "www", "app", "admin", "painel", "revenda", "mail", "smtp", "caddy", "db", "chat", "operacao", "status", "static"];
export const slugProblem = (slug, data) => {
  if (!slug) return "Escolha um nome curto para o endereço.";
  if (!/^[a-z][a-z0-9-]{2,29}$/.test(slug) || slug.endsWith("-")) return "Use de 3 a 30 letras minúsculas, números e hífen, começando por letra.";
  if (RESERVED.includes(slug)) return "Este nome é do próprio sistema. Escolha outro.";
  if ((data.clientes || []).some((c) => c.cliente === slug)) return "Já existe um cliente com este nome.";
  if ((data.pedidos || []).some((p) => p.cliente === slug && p.acao === "criar" && !p.resultado)) return "Já há um pedido de criação com este nome.";
  return "";
};
// o endereço que o cliente terá, quando algum cliente já mostra qual é o domínio da revenda
export const addressPreview = (slug, data) => {
  const sample = (data.clientes || []).map((c) => c.dominio).find((d) => d && d.includes("."));
  return sample ? `${slug || "nome"}.${sample.slice(sample.indexOf(".") + 1)}` : "";
};

// os planos que o servidor aceita hoje e o que muda entre eles (deploy/tenants/novo-cliente.sh); os planos novos entram quando o servidor aceitar
export const PLAN_CARDS = [
  { id: "basico", name: "Básico", includes: "Até 2 números de WhatsApp por QR Code" },
  { id: "completo", name: "Completo", includes: "Até 5 números de WhatsApp por QR Code" },
];
