// Situação de pagamento dos boletos na tela (ESP-024, partes B e C).
//
// ESTE É O ÚNICO ARQUIVO QUE CONHECE O FORMATO DA API DE PAGAMENTO. Contrato: Shared/tecnologia/contrato_boletos_estados.md (Construtor,
// 06/12/2026; vale até o PR 1a abrir, e o nome de um campo só muda com aviso). Quando a API mudar, só este arquivo muda.
//
//   GET /billets/cycles/:mes/:polo
//     cycle.channel: "qr_tutor" | "oficial"
//     students[]: { id, name, rgm, course, ..., billet: null | { id, situation, payStatus, paidAt, paidSource, onHold, canceledAt,
//                   dueDate, effectiveDueDate, amountCents, hasPdf, send: null | { status, at, channel } } }
//     counts.payment: { total, enviados, pagos, pagoInformado, pendentes, vencidosSemConfirmacao, emAnalise, cancelados, aguardando, totalCents, paidCents }
//     billets[]: a lista de antes (check, noBilletReason...), que a tela ainda usa para conferir PDFs e anexar
//   GET /billets/months/:mes/summary: polos[].payment, com as mesmas chaves de counts.payment
//   Baixa (só administrador): POST /billets/items/:id/payment { reason, paidAt? }   Desfazer: POST /billets/items/:id/payment/undo { reason }
//     motivo de 5 a 300 caracteres, sem CPF; resposta { billet, changed }; repetir a mesma ação não muda nada.
//
// REGRA FIXA: a tela nunca inventa "pago". "Pago" só aparece quando a API diz (`situation: "pago"`). A `situation` vem pronta do servidor
// (a tela não calcula "vencido"). "Vencido" e "sem confirmação" são o MESMO estado e nunca querem dizer "não pagou": o aluno pode ter pago.
// Sem `situation` (API antiga ou campo ausente), o boleto aparece como "Sem confirmação".
import api from "../../services/api";

// ---- estados que a tela mostra ------------------------------------------------------------------------------------------------------
export const STATE = {
  pago: "pago",
  pagoInformado: "pago_informado",
  pendente: "pendente",
  vencido: "vencido",
  aguardando: "aguardando",
  emAnalise: "em_analise",
  cancelado: "cancelado",
  semBoleto: "sem_boleto",
  semConfirmacao: "sem_confirmacao",
};

// o que o servidor diz (`situation`) e o estado da tela; registrado e enviado são "Pendente" (dentro do prazo, sem baixa)
const FROM_SERVER = {
  pago: STATE.pago,
  pago_informado: STATE.pagoInformado,
  registrado: STATE.pendente,
  enviado: STATE.pendente,
  vencido_sem_confirmacao: STATE.vencido,
  aguardando: STATE.aguardando,
  em_analise: STATE.emAnalise,
  cancelado: STATE.cancelado,
};

// rótulo, cor (variável do tema), explicação curta e, quando precisa, a legenda que fica sob o selo
export const STATE_INFO = {
  pago: { label: "Pago", tone: "won", hint: "Baixa registrada." },
  pago_informado: { label: "Pago (informado)", tone: "won", hint: "Pagamento informado, ainda sem baixa. Vale por 14 dias.", note: "Pagamento não verificado" },
  pendente: { label: "Pendente", tone: "warn", hint: "Dentro do prazo, sem baixa.", note: "Pagamento não verificado" },
  vencido: { label: "Vencido", tone: "lost", hint: "O vencimento passou sem baixa. Não quer dizer que o aluno não pagou.", note: "Sem confirmação de pagamento" },
  aguardando: { label: "Aguardando", tone: "muted", hint: "Ainda não há boleto conferido para este aluno." },
  em_analise: { label: "Em análise", tone: "violet", hint: "O administrador pôs o boleto em análise." },
  cancelado: { label: "Cancelado", tone: "muted", hint: "Boleto cancelado." },
  sem_boleto: { label: "Sem boleto", tone: "muted", hint: "O aluno não tem boleto neste mês." },
  sem_confirmacao: { label: "Sem confirmação", tone: "muted", hint: "O sistema não informou a situação do pagamento." },
};

// a ordem do filtro e da ordenação por situação (primeiro o que pede atenção)
export const STATE_ORDER = ["vencido", "pendente", "sem_confirmacao", "em_analise", "pago_informado", "aguardando", "pago", "cancelado", "sem_boleto"];

export const SEND_INFO = {
  na_fila: "Na fila", enviando: "Enviando", enviado: "Enviado", entregue: "Entregue", lido: "Lido", falhou: "Falhou", sem_canal: "Sem canal", cancelado: "Cancelado", nao_enviado: "Não enviado",
};
const SENT = ["enviado", "entregue", "lido"];
export const CHANNEL_SHORT = { qr_tutor: "Tutor (QR)", oficial: "Oficial", whatsapp: "WhatsApp", email: "E-mail", sem_canal: "Sem canal" };

// ---- o estado de um boleto -----------------------------------------------------------------------------------------------------------
// `billet` = o boleto mensal do aluno (ou null). Nada é calculado aqui: só traduz o que a API devolveu.
export const paymentState = (billet) => {
  if (!billet || billet.check === "sem_boleto") return STATE.semBoleto;
  if (billet.canceledAt) return STATE.cancelado;
  if (billet.situation && FROM_SERVER[billet.situation]) return FROM_SERVER[billet.situation];
  // sem `situation`: só o que a API diz de forma explícita vale; o resto é "Sem confirmação"
  if (billet.payStatus === "pago") return STATE.pago;
  if (billet.payStatus === "pago_informado") return STATE.pagoInformado;
  return STATE.semConfirmacao;
};

// A API de pagamento (PRs 1a e 1b do backend) pode ainda não estar no servidor: sem `situation` em NENHUM boleto, a tela não mostra situação,
// filtro, baixa nem contagem de pagamento (nada seria verdade) e diz que a situação chega na próxima atualização.
export const NO_PAYMENT_TEXT = "A situação de pagamento chega na próxima atualização.";
// a linha deste aluno traz a situação do servidor (só então "Dar baixa" e "Desfazer a baixa" existem para ele)
export const hasSituation = (row) => !!(row && row.billet && row.billet.situation);
// o servidor entrega a situação de pagamento: em pelo menos um boleto, ou na contagem do polo (`counts.payment`, que existe mesmo quando o
// polo ou o mês ainda não tem boleto com situação: aí a frase "chega na próxima atualização" seria falsa)
export const paymentReady = (rows, view) => (rows || []).some(hasSituation) || !!(view && view.counts && view.counts.payment && typeof view.counts.payment === "object");

// "pago depois do vencimento": a data do pagamento comparada com o vencimento do PDF (as duas vêm da API)
export const paidLate = (billet) => !!(billet && billet.paidAt && billet.dueDate && String(billet.paidAt).slice(0, 10) > String(billet.dueDate).slice(0, 10));

// ---- as linhas da relação (aluno + boleto) --------------------------------------------------------------------------------------------
// `view` = a resposta de GET /billets/cycles/:mes/:polo. Uma linha por aluno, com o que a tabela e os cartões precisam.
export const buildRows = (view) => {
  if (!view || !view.students) return [];
  const legacy = new Map();
  const charge = new Map();
  (view.billets || []).forEach((b) => {
    if (!b.studentId) return;
    if (b.kind === "mensal") legacy.set(b.studentId, b);
    else if (b.kind === "cobranca") charge.set(b.studentId, b);
  });
  const poloChannel = (view.cycle && view.cycle.channel) || null;
  return view.students.map((st) => {
    const old = legacy.get(st.id) || null;
    // o boleto novo (com a situação) por cima da linha de antes (conferência, motivo de "sem boleto")
    const billet = st.billet || old ? { ...(old || {}), ...(st.billet || {}) } : null;
    const state = paymentState(billet);
    const send = billet && billet.send ? billet.send : null;
    const sendStatus = send ? send.status : null;
    // canal do envio: o do polo (número do tutor ou oficial); "Sem canal" quando o envio disse isso; e-mail quando saiu por e-mail
    const channel = sendStatus === "sem_canal" ? "sem_canal" : send && send.channel === "email" ? "email" : poloChannel;
    return {
      id: st.id, student: st, billet, charge: charge.get(st.id) || null, state,
      name: st.name || "", rgm: st.rgm || "", course: st.course || "", channel,
      send: sendStatus, sentAt: send ? send.at || null : null,
      dueDate: billet && (billet.effectiveDueDate || billet.dueDate) ? String(billet.effectiveDueDate || billet.dueDate).slice(0, 10) : "",
      amountCents: billet && billet.amountCents ? Number(billet.amountCents) : 0,
      paidAt: billet ? billet.paidAt || null : null,
    };
  });
};

// ---- contagens ----------------------------------------------------------------------------------------------------------------------
// total = alunos com boleto vigente (a base da porcentagem); students = alunos do polo
export const emptyTotals = () => ({ students: 0, total: 0, sent: 0, paid: 0, informed: 0, pending: 0, overdue: 0, waiting: 0, hold: 0, canceled: 0, totalCents: 0, paidCents: 0 });

const n = (v) => Number(v) || 0;

// as chaves de `counts.payment` (e de `polos[].payment`) → as da tela
const fromPayment = (pay, students) => ({
  students: n(students), total: n(pay.total), sent: n(pay.enviados), paid: n(pay.pagos), informed: n(pay.pagoInformado), pending: n(pay.pendentes),
  overdue: n(pay.vencidosSemConfirmacao), waiting: n(pay.aguardando), hold: n(pay.emAnalise), canceled: n(pay.cancelados), totalCents: n(pay.totalCents), paidCents: n(pay.paidCents),
});

// o resumo de um polo vindo da API; null quando a API ainda não devolve pagamento
export const poloPayment = (p) => (p && p.payment && typeof p.payment === "object" ? fromPayment(p.payment, p.students) : null);

// o polo aberto: a contagem do servidor quando existe; senão, a soma das linhas carregadas
export const cycleTotals = (view, rows) => {
  const pay = view && view.counts && view.counts.payment;
  if (pay && typeof pay === "object") return fromPayment(pay, rows.length);
  return rows.reduce((t, r) => {
    t.students += 1;
    if (r.send && SENT.includes(r.send)) t.sent += 1;
    if (r.state === STATE.semBoleto) return t;
    if (r.state !== STATE.cancelado) { t.total += 1; t.totalCents += r.amountCents; }
    if (r.state === STATE.pago) { t.paid += 1; t.paidCents += r.amountCents; }
    if (r.state === STATE.pagoInformado) t.informed += 1;
    if (r.state === STATE.pendente) t.pending += 1;
    if (r.state === STATE.vencido) t.overdue += 1;
    if (r.state === STATE.aguardando) t.waiting += 1;
    if (r.state === STATE.emAnalise) t.hold += 1;
    if (r.state === STATE.cancelado) t.canceled += 1;
    return t;
  }, emptyTotals());
};

// soma dos polos que têm pagamento; `partial` = algum polo ainda não devolveu
export const sumPolos = (polos) => {
  const out = emptyTotals();
  let known = 0;
  (polos || []).forEach((p) => {
    const pay = poloPayment(p);
    if (!pay) { out.students += n(p.students); return; }
    known += 1;
    Object.keys(out).forEach((k) => { out[k] += pay[k]; });
  });
  return { totals: out, known, partial: known < (polos || []).length };
};

// porcentagem de pagos (0 a 100), nunca passa de 100
export const pct = (part, whole) => (whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : 0);

// ---- busca, filtro e ordenação da relação -------------------------------------------------------------------------------------------
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export const SORTS = {
  nome: "Nome", situacao: "Situação", vencimento: "Vencimento", valor: "Valor",
};

export const filterRows = (rows, { q = "", state = "todos" } = {}) => {
  const needle = norm(q);
  return rows.filter((r) => (state === "todos" || r.state === state) && (!needle || norm(r.name).includes(needle) || norm(r.rgm).includes(needle)));
};

export const sortRows = (rows, sort = "nome", dir = "asc") => {
  const sign = dir === "desc" ? -1 : 1;
  const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR");
  if (sort === "nome" || !SORTS[sort]) return [...rows].sort((a, b) => sign * byName(a, b));
  const key = { situacao: (r) => STATE_ORDER.indexOf(r.state), vencimento: (r) => r.dueDate || null, valor: (r) => r.amountCents || null }[sort];
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    // quem não tem vencimento ou valor vai sempre para o fim, em qualquer direção
    if (ka === null || kb === null) return ka === kb ? byName(a, b) : ka === null ? 1 : -1;
    return (ka < kb ? -sign : ka > kb ? sign : 0) || byName(a, b);
  });
};

// ---- ações do administrador ---------------------------------------------------------------------------------------------------------
export const PAY_NOTE_MIN = 5;
export const PAY_NOTE_MAX = 300;
// `paidAt` ("AAAA-MM-DD", opcional, nunca no futuro); o servidor confere o motivo de novo e recusa o que parece CPF
export const markPaid = (billetId, reason, paidAt) => api.post(`/billets/items/${billetId}/payment`, paidAt ? { reason, paidAt } : { reason });
export const undoPaid = (billetId, reason) => api.post(`/billets/items/${billetId}/payment/undo`, { reason });

// ---- dados fictícios (só para os testes e para o desenho; nunca usados pela tela em produção) -----------------------------------------
const billet = (id, o) => ({ id, payStatus: "nao_verificado", paidAt: null, paidSource: null, paidInformedUntil: null, onHold: false, canceledAt: null, hasPdf: true, amountCents: 19900, ...o });
export const SAMPLE_VIEW = {
  cycle: { id: 1, month: "2027-02", poloId: 1, status: "aberto", statusImportedAt: "2027-02-01T12:00:00Z", selected: true, term: "2027/1", channel: "qr_tutor" },
  counts: { students: 5, active: 5, ok: 4, conferir: 0, bloqueado: 0, semBoleto: 1, semContato: 0, semSituacao: 0, cobrancas: 0, totalCents: 79600 },
  students: [
    { id: 1, name: "Aluno Exemplo Um", rgm: "100001", course: "Curso Exemplo A", active: true, hasWhatsapp: true, hasEmail: true, optIn: true, optInSource: "matricula", talkedBefore: true,
      billet: billet(11, { situation: "pago", payStatus: "pago", paidAt: "2027-02-08", paidSource: "manual", dueDate: "2027-02-10", effectiveDueDate: "2027-02-10", send: { status: "entregue", at: "2027-02-02T13:00:00Z", channel: "whatsapp" } }) },
    { id: 2, name: "Aluno Exemplo Dois", rgm: "100002", course: "Curso Exemplo B", active: true, hasWhatsapp: true, hasEmail: false, optIn: true, optInSource: "matricula", talkedBefore: true,
      billet: billet(12, { situation: "enviado", dueDate: "2027-02-25", effectiveDueDate: "2027-02-25", send: { status: "enviado", at: "2027-02-02T13:05:00Z", channel: "whatsapp" } }) },
    { id: 3, name: "Aluno Exemplo Três", rgm: "100003", course: "Curso Exemplo A", active: true, hasWhatsapp: true, hasEmail: true, optIn: true, optInSource: "admin", talkedBefore: true,
      billet: billet(13, { situation: "vencido_sem_confirmacao", dueDate: "2027-02-05", effectiveDueDate: "2027-02-05", send: { status: "entregue", at: "2027-02-02T13:10:00Z", channel: "whatsapp" } }) },
    { id: 4, name: "Aluno Exemplo Quatro", rgm: "100004", course: "Curso Exemplo C", active: true, hasWhatsapp: false, hasEmail: false, optIn: false, talkedBefore: false, billet: null },
    { id: 5, name: "Aluno Exemplo Cinco", rgm: "100005", course: "Curso Exemplo B", active: true, hasWhatsapp: true, hasEmail: true, optIn: true, talkedBefore: true,
      billet: billet(14, { situation: "registrado", dueDate: "2027-02-20", effectiveDueDate: "2027-02-20", send: null }) },
  ],
  billets: [
    { id: 11, studentId: 1, kind: "mensal", check: "ok", amountCents: 19900, dueDate: "2027-02-10", hasPdf: true },
    { id: 12, studentId: 2, kind: "mensal", check: "ok", amountCents: 19900, dueDate: "2027-02-25", hasPdf: true },
    { id: 13, studentId: 3, kind: "mensal", check: "ok", amountCents: 19900, dueDate: "2027-02-05", hasPdf: true },
    { id: 14, studentId: 5, kind: "mensal", check: "ok", amountCents: 19900, dueDate: "2027-02-20", hasPdf: true },
  ],
  pending: [],
  batches: [],
};
