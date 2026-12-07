import { STATE, STATE_INFO, filterRows, hasSituation, poloPayment } from "./billetStatus";

// Tela de Boletos limpa (ESP-025, T17, chave ui_v2_boletos): os filtros de situação, a ação principal de cada linha e o motivo de um polo estar
// fora. Nada aqui inventa situação: tudo vem de billetStatus (que só repete o que o servidor disse).
export const FILTERS = [
  { key: "todos", label: "Todos", states: null },
  { key: "pago", label: "Pago", states: [STATE.pago] },
  { key: "avencer", label: "A vencer", states: [STATE.pendente] },
  { key: "vencido", label: "Vencido", states: [STATE.vencido] },
  // quem não tem boleto valendo neste mês: sem boleto, aguardando a conferência ou cancelado
  { key: "fora", label: "Fora do envio", states: [STATE.semBoleto, STATE.aguardando, STATE.cancelado] },
  // só aparecem quando há alguém nelas (para ninguém ficar escondido)
  { key: "informado", label: "Pago (informado)", states: [STATE.pagoInformado], rare: true },
  { key: "analise", label: "Em análise", states: [STATE.emAnalise], rare: true },
];
export const stateText = (state) => (state === STATE.pendente ? "A vencer" : (STATE_INFO[state] || STATE_INFO.sem_confirmacao).label);

const inFilter = (row, key) => {
  const f = FILTERS.find((x) => x.key === key);
  return !f || !f.states || f.states.includes(row.state);
};
export const countsOf = (rows) => Object.fromEntries(FILTERS.map((f) => [f.key, rows.filter((r) => inFilter(r, f.key)).length]));
export const shownRows = (rows, { q = "", filter = "todos" } = {}) => filterRows(rows, { q }).filter((r) => inFilter(r, filter));

// a ação principal da linha (uma só), conforme a situação e quem está olhando
export const mainAction = (row, { admin, paymentReady, paymentOn, noPdf }) => {
  const b = row.billet;
  if (admin && b && (b.check === "conferir" || b.check === "bloqueado")) return "conferir";
  if (admin && paymentReady && paymentOn && hasSituation(row) && ![STATE.pago, STATE.cancelado, STATE.semBoleto, STATE.aguardando].includes(row.state)) return "baixa";
  if (admin && [STATE.semBoleto, STATE.aguardando].includes(row.state) && row.student.active) return "pendencia";
  if (!noPdf && b && b.hasPdf) return "pdf";
  return null;
};

// por que um polo não está no envio (texto curto); "" quando está
export const poloReason = (p) => {
  if (!p) return "";
  if (!p.siaaCode) return "Falta o código SIAA deste polo";
  if (!p.selected) return "Este polo está fora do envio deste mês";
  return "";
};

export const poloRows = (polos) => (polos || []).map((p) => ({ id: p.id, name: p.name, reason: poloReason(p), pay: poloPayment(p), students: Number(p.students) || 0, imported: !!p.imported }));
