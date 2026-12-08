// T16: o que a área da revenda diz sobre cada cliente (sem tela, testado à parte)
const PLANS = { basico: "Básico", completo: "Completo", captacao: "Captação", polo: "Polo", rede: "Rede", gestao: "Gestão Completa" };
export const PLAN_OPTIONS = Object.entries(PLANS);
export const planName = (p) => PLANS[p] || p || "—";

export const situationOf = (c) => {
  if (c.estado === "suspenso") return { id: "suspenso", text: "Suspenso", tone: "muted" };
  if (c.saude === "ok") return { id: "no-ar", text: "No ar", tone: "won" };
  return { id: "fora", text: "Fora do ar", tone: "lost" };
};

// o pedido ainda sem resultado de um cliente (o servidor executa em até um minuto)
const ACTIONS = { criar: "criação", suspender: "suspensão", reativar: "reativação", plano: "troca de plano" };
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

// onde fica o banco do cliente (o servidor só diz "servidor" ou o endereço do Supabase, nunca a senha)
export const dbText = (c) => {
  const b = c && c.banco;
  if (!b) return "Não informado";
  return b.tipo === "supabase" ? `Supabase (${b.host})` : "Servidor compartilhado";
};
// o nome do secret do GitHub com a conexão do banco do cliente (letras maiúsculas e "_" no lugar do "-")
export const secretNameOf = (cliente) => `CLIENTE_DB_${String(cliente || "").toUpperCase().replace(/-/g, "_")}`;
