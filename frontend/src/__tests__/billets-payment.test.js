import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve("motivo do teste")) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import Billets from "../pages/Billets";
import {
  SAMPLE_VIEW, STATE, buildRows, cycleTotals, filterRows, paidLate, paymentReady, paymentState, poloPayment, sortRows, sumPolos,
} from "../pages/Billets/billetStatus";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// Tela de Boletos: situação do pagamento (ESP-024), no formato do contrato do Construtor (Shared/tecnologia/contrato_boletos_estados.md). Dados fictícios.
describe("situação do pagamento (billetStatus)", () => {
  it("nunca inventa pago: sem `situation` da API é 'Sem confirmação'; pago só quando a API diz", () => {
    expect(paymentState({ check: "ok", dueDate: "2020-01-10" })).toBe(STATE.semConfirmacao);
    expect(paymentState({ check: "ok", dueDate: "2020-01-10", payStatus: "nao_verificado" })).toBe(STATE.semConfirmacao);
    expect(paymentState({ situation: "pago", payStatus: "pago" })).toBe(STATE.pago);
    expect(paymentState({ payStatus: "pago" })).toBe(STATE.pago);
    // vencimento passado nunca vira pago: a tela nem calcula vencido
    expect(paymentState({ situation: "enviado", payStatus: "nao_verificado", dueDate: "2020-01-10" })).toBe(STATE.pendente);
  });
  it("traduz cada situação do servidor", () => {
    const of = (situation) => paymentState({ situation });
    expect(of("aguardando")).toBe(STATE.aguardando);
    expect(of("registrado")).toBe(STATE.pendente);
    expect(of("enviado")).toBe(STATE.pendente);
    expect(of("pago_informado")).toBe(STATE.pagoInformado);
    expect(of("em_analise")).toBe(STATE.emAnalise);
    expect(of("cancelado")).toBe(STATE.cancelado);
    expect(of("vencido_sem_confirmacao")).toBe(STATE.vencido);
    expect(paymentState({ situation: "enviado", canceledAt: "2027-02-01T00:00:00Z" })).toBe(STATE.cancelado);
    expect(paymentState(null)).toBe(STATE.semBoleto);
    expect(paymentState({ check: "sem_boleto", situation: "aguardando" })).toBe(STATE.semBoleto);
  });
  it("pago depois do vencimento vem da comparação das datas da API", () => {
    expect(paidLate({ paidAt: "2027-02-12", dueDate: "2027-02-10" })).toBe(true);
    expect(paidLate({ paidAt: "2027-02-10", dueDate: "2027-02-10" })).toBe(false);
    expect(paidLate({ paidAt: null, dueDate: "2027-02-10" })).toBe(false);
  });
  it("conta pelas linhas quando a API não manda counts.payment, e usa a contagem do servidor quando manda", () => {
    const rows = buildRows(SAMPLE_VIEW);
    expect(cycleTotals(SAMPLE_VIEW, rows)).toMatchObject({ students: 5, total: 4, sent: 3, paid: 1, pending: 2, overdue: 1, waiting: 0, totalCents: 79600, paidCents: 19900 });
    const withCounts = { ...SAMPLE_VIEW, counts: { ...SAMPLE_VIEW.counts, payment: { total: 40, enviados: 31, pagos: 12, pagoInformado: 2, pendentes: 14, vencidosSemConfirmacao: 9, emAnalise: 1, cancelados: 0, aguardando: 3, totalCents: 796000, paidCents: 238800 } } };
    expect(cycleTotals(withCounts, rows)).toMatchObject({ students: 5, total: 40, sent: 31, paid: 12, informed: 2, pending: 14, overdue: 9, waiting: 3, hold: 1, totalCents: 796000, paidCents: 238800 });
  });
  it("o vencimento da linha é o efetivo (dia não útil) e o canal é o do ciclo", () => {
    const view = { ...SAMPLE_VIEW, cycle: { ...SAMPLE_VIEW.cycle, channel: "oficial" }, students: [{ ...SAMPLE_VIEW.students[1], billet: { ...SAMPLE_VIEW.students[1].billet, dueDate: "2027-02-27", effectiveDueDate: "2027-03-01" } }] };
    const [row] = buildRows(view);
    expect(row.dueDate).toBe("2027-03-01");
    expect(row.channel).toBe("oficial");
  });
  it("busca sem acento e sem caixa, filtra por situação e ordena com 'sem valor' sempre no fim", () => {
    const rows = buildRows(SAMPLE_VIEW);
    expect(filterRows(rows, { q: "tres" }).map((r) => r.rgm)).toEqual(["100003"]);
    expect(filterRows(rows, { q: "100002" }).length).toBe(1);
    expect(filterRows(rows, { state: STATE.vencido }).map((r) => r.rgm)).toEqual(["100003"]);
    expect(sortRows(rows, "valor", "desc").map((r) => r.rgm).slice(-1)).toEqual(["100004"]);
    expect(sortRows(rows, "valor", "asc").map((r) => r.rgm).slice(-1)).toEqual(["100004"]);
    expect(sortRows(rows, "vencimento", "asc").map((r) => r.rgm).slice(0, 2)).toEqual(["100003", "100001"]);
    expect(sortRows(rows, "situacao", "asc")[0].state).toBe(STATE.vencido);
    expect(sortRows(rows, "nome", "desc")[0].rgm).toBe("100001");
  });
  it("o resumo do polo sem pagamento da API vira null (a tela diz 'ainda não informado')", () => {
    expect(poloPayment({ id: 1, students: 3 })).toBeNull();
    expect(poloPayment({ id: 1, students: 3, payment: { total: 3, pagos: 1, totalCents: 100, paidCents: 40 } })).toMatchObject({ students: 3, total: 3, paid: 1, paidCents: 40 });
    const sum = sumPolos([{ id: 1, students: 3, payment: { total: 3, pagos: 1 } }, { id: 2, students: 4 }]);
    expect(sum.partial).toBe(true);
    expect(sum.totals.paid).toBe(1);
  });
});

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const polo = (id, name, payment) => ({ id, name, siaaCode: "1893", selected: true, imported: true, students: 5, billets: { ok: 4, conferir: 0, bloqueado: 0, semBoleto: 1 }, batches: { rascunho: 0, aguardando: 0, aprovado: 0, concluido: 1 }, sends: { total: 4, delivered: 3, sent: 1, failed: 0, queued: 0 }, ...(payment ? { payment } : {}) });
const summaryWith = { month: "2027-02", polos: [polo(1, "Polo Exemplo", { total: 5, enviados: 3, pagos: 1, pagoInformado: 0, pendentes: 2, vencidosSemConfirmacao: 1, emAnalise: 0, cancelados: 0, aguardando: 1, totalCents: 79600, paidCents: 19900 }), polo(2, "Polo Dois")] };
const overviewOf = (me) => ({ polos: [{ id: 1, name: "Polo Exemplo" }, { id: 2, name: "Polo Dois" }], me, batches: [] });
const routes = (me, view = SAMPLE_VIEW) => (url) => {
  if (url === "/billets") return Promise.resolve({ data: overviewOf(me) });
  if (url.startsWith("/billets/cycles/")) return Promise.resolve({ data: view });
  if (/\/summary$/.test(url)) return Promise.resolve({ data: summaryWith });
  return Promise.reject(new Error(`não esperado: ${url}`));
};
const mount = () => render(<ThemeProvider theme={theme}><AuthContext.Provider value={{ user: { id: 1, profile: "admin", queues: [] } }}><MemoryRouter initialEntries={["/boletos"]}><Billets /></MemoryRouter></AuthContext.Provider></ThemeProvider>);
const admin = { admin: true, approver: false, coordination: false };
const coord = { admin: false, approver: false, coordination: true };

describe("tela Boletos: relação de alunos com a situação de pagamento", () => {
  it("mostra a faixa de indicadores e o selo de cada aluno", async () => {
    api.get.mockImplementation(routes(coord));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    expect(screen.getByTestId("ind-students").textContent).toBe("5");
    expect(screen.getByTestId("ind-sent").textContent).toBe("3");
    expect(screen.getByTestId("ind-paid").textContent).toBe("1");
    expect(screen.getByTestId("ind-pending").textContent).toBe("2");
    expect(screen.getByTestId("ind-overdue").textContent).toBe("1");
    expect(screen.getByTestId("ind-waiting").textContent).toBe("0");
    const row = (name) => screen.getByText(name).closest("tr");
    expect(within(row("Aluno Exemplo Um")).getByText("Pago")).toBeTruthy();
    expect(within(row("Aluno Exemplo Dois")).getByText("Pendente")).toBeTruthy();
    expect(within(row("Aluno Exemplo Três")).getByText("Vencido")).toBeTruthy();
    expect(within(row("Aluno Exemplo Cinco")).getByText("Pendente")).toBeTruthy();
    // legenda: o vencimento passado nunca quer dizer que não pagou
    expect(within(row("Aluno Exemplo Três")).getByText("Sem confirmação de pagamento")).toBeTruthy();
    expect(within(row("Aluno Exemplo Dois")).getByText("Pagamento não verificado")).toBeTruthy();
    expect(within(row("Aluno Exemplo Quatro")).getByText("Sem boleto")).toBeTruthy();
    // colunas pedidas
    ["Aluno e curso", "RGM", "Canal", "Envio", "Vencimento", "Valor", "Situação"].forEach((h) => expect(screen.getByRole("columnheader", { name: h })).toBeTruthy());
    expect(within(row("Aluno Exemplo Um")).getByText("R$ 199,00")).toBeTruthy();
    expect(within(row("Aluno Exemplo Um")).getByText("10/02/2027")).toBeTruthy();
  });

  it("cartão do polo mostra o progresso; polo sem dados de pagamento diz 'ainda não informado'", async () => {
    api.get.mockImplementation(routes(coord));
    mount();
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    const one = screen.getByRole("listitem", { name: "Abrir a relação de Polo Exemplo" });
    expect(one.textContent).toContain("1 de 5 pagos");
    expect(within(one).getByText("20%")).toBeTruthy();
    expect(within(one).getByText("Total R$ 796,00")).toBeTruthy();
    expect(within(one).getByText("Pago R$ 199,00")).toBeTruthy();
    const two = screen.getByRole("listitem", { name: "Abrir a relação de Polo Dois" });
    expect(within(two).getByText("Pagamento ainda não informado")).toBeTruthy();
    expect(within(two).queryByRole("progressbar")).toBeNull();
    fireEvent.click(two);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith(expect.stringMatching(/\/billets\/cycles\/[0-9-]+\/2$/)));
  });

  it("busca por nome ou RGM, filtro por situação e limpar filtros", async () => {
    api.get.mockImplementation(routes(coord));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Buscar aluno por nome ou RGM"), { target: { value: "100002" } });
    expect(screen.queryByText("Aluno Exemplo Um")).toBeNull();
    expect(screen.getByText("Aluno Exemplo Dois")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar aluno por nome ou RGM"), { target: { value: "zzz" } });
    expect(screen.getByText("Nenhum aluno encontrado.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByText("Aluno Exemplo Um")).toBeTruthy();
  });

  it("só o administrador dá baixa: pede o motivo (mínimo de 5 letras) e envia", async () => {
    api.get.mockImplementation(routes(admin));
    api.post.mockResolvedValue({ data: { ok: true } });
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    // pago, vencido sem baixa e sem boleto: "Dar baixa" só nos que ainda não foram pagos
    expect(screen.queryByRole("button", { name: "Dar baixa em Aluno Exemplo Um" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dar baixa em Aluno Exemplo Quatro" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dar baixa em Aluno Exemplo Dois" }));
    const confirm = screen.getByRole("button", { name: "Dar baixa" });
    expect(confirm.disabled).toBe(true);
    // LGPD: the reason stays in the history of the slip; the screen tells not to write data of the student in it
    expect(screen.getByText(/Não escreva nome, CPF, RGM, telefone ou outro dado do aluno/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "ok" } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "comprovante conferido" } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billets/items/12/payment", { reason: "comprovante conferido" }));
  });

  it("desfazer a baixa também é só do administrador e pede motivo", async () => {
    api.get.mockImplementation(routes(admin));
    api.post.mockResolvedValue({ data: { changed: true } });
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Aluno Exemplo Um" }));
    fireEvent.click(screen.getByRole("button", { name: "Desfazer a baixa" }));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "baixa feita no aluno errado" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Desfazer a baixa" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billets/items/11/payment/undo", { reason: "baixa feita no aluno errado" }));
  });

  it("coordenação não dá baixa nem desfaz", async () => {
    api.get.mockImplementation(routes(coord));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /Dar baixa/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Aluno Exemplo Um" }));
    expect(screen.queryByRole("button", { name: "Desfazer a baixa" })).toBeNull();
  });

  it("com as ações de pagamento desligadas no servidor (paymentActionsEnabled: false) a tela não oferece \"Dar baixa\" nem \"Desfazer a baixa\" (em vez de um 409)", async () => {
    api.get.mockImplementation(routes(admin, { ...SAMPLE_VIEW, paymentActionsEnabled: false }));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /Dar baixa/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Aluno Exemplo Um" }));
    expect(screen.queryByRole("button", { name: "Desfazer a baixa" })).toBeNull();
  });

  it("ligadas (ou sem a informação), o administrador as vê", async () => {
    for (const view of [{ ...SAMPLE_VIEW, paymentActionsEnabled: true }, SAMPLE_VIEW]) {
      api.get.mockImplementation(routes(admin, view));
      mount();
      await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
      expect(screen.getByRole("button", { name: "Dar baixa em Aluno Exemplo Dois" })).toBeTruthy();
      cleanup();
    }
  });

  it("a secretaria vê só a situação: sem PDF, sem valor, sem vencimento e sem a aba de conferir", async () => {
    api.get.mockImplementation(routes({ admin: false, approver: false, coordination: false, billetDesk: true }));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /^PDF de/ })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Valor" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Vencimento" })).toBeNull();
    expect(screen.queryByText("R$ 199,00")).toBeNull();
    expect(screen.queryByRole("tab", { name: /Conferir PDFs/ })).toBeNull();
    expect(screen.getByText("Pago")).toBeTruthy();
  });

  it("carregando mostra o esqueleto; erro oferece tentar de novo; polo sem aluno é tratado", async () => {
    let release;
    api.get.mockImplementation((url) => (url.startsWith("/billets/cycles/") ? new Promise((r) => { release = () => r({ data: SAMPLE_VIEW }); }) : routes(coord)(url)));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-loading")).toBeTruthy());
    release();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    cleanup();

    api.get.mockImplementation((url) => (url.startsWith("/billets/cycles/") ? Promise.reject(new Error("falhou")) : routes(coord)(url)));
    mount();
    await waitFor(() => expect(screen.getByText("Não foi possível carregar a relação de alunos.")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    cleanup();

    api.get.mockImplementation(routes(coord, { ...SAMPLE_VIEW, students: [], billets: [] }));
    mount();
    await waitFor(() => expect(screen.getByText("Nenhum aluno cadastrado neste polo.")).toBeTruthy());
  });

  it("no celular a tabela vira lista de cartões", async () => {
    const original = window.matchMedia;
    window.matchMedia = (query) => ({ matches: /max-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    try {
      api.get.mockImplementation(routes(admin));
      mount();
      await waitFor(() => expect(screen.getByRole("list", { name: "Alunos do polo" })).toBeTruthy());
      expect(screen.queryByRole("table")).toBeNull();
      const card = screen.getByText("Aluno Exemplo Dois").closest("[role=listitem]");
      expect(within(card).getByText("Pendente")).toBeTruthy();
      expect(within(card).getByText("R$ 199,00")).toBeTruthy();
      expect(within(card).getByRole("button", { name: "Dar baixa em Aluno Exemplo Dois" })).toBeTruthy();
    } finally { window.matchMedia = original; }
  });

  it("nenhuma função antiga se perdeu: abas Importar, Conferir PDFs, Lotes, Pendências e Polos e números", async () => {
    api.get.mockImplementation(routes(admin));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    ["Alunos", "Importar", "Conferir PDFs", "Lotes", "Pendências", "Polos e números"].forEach((n) => expect(screen.getByRole("tab", { name: new RegExp(n) })).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: /Conferir PDFs/ }));
    await waitFor(() => expect(screen.getByText("Boletos conferidos")).toBeTruthy());
    expect(screen.getByText("Total conferido")).toBeTruthy();
  });
});

// A tela foi publicada antes da API de pagamento (PRs 1a e 1b do backend): sem `situation` do servidor ela não mostra situação, filtro,
// contagem nem baixa, e diz que a situação chega na próxima atualização. O formato abaixo é o de produção: sem `billet` nos alunos.
describe("tela Boletos sem a API de pagamento (o que está em produção)", () => {
  const OLD_API = { ...SAMPLE_VIEW, cycle: { ...SAMPLE_VIEW.cycle, channel: undefined }, students: SAMPLE_VIEW.students.map(({ billet, course, ...s }) => s) };
  const row = (name) => screen.getByText(name).closest("tr");

  it("administrador: nenhum botão de baixa nem de desfazer, nenhum filtro ou coluna de situação, nenhuma contagem de pagamento", async () => {
    api.get.mockImplementation(routes(admin, OLD_API));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    expect(screen.getByTestId("no-payment").textContent).toBe("A situação de pagamento chega na próxima atualização.");
    expect(screen.queryByRole("button", { name: /Dar baixa/ })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Situação" })).toBeNull();
    expect(screen.queryByText(/^Todas \(/)).toBeNull();
    for (const label of ["Pago", "Pendente", "Vencido", "Sem confirmação", "Aguardando"]) expect(screen.queryByText(label), label).toBeNull();
    // a faixa traz só os alunos; sem Pagos, Pendentes, Vencidos, Enviados nem barra de pagos
    expect(screen.getByTestId("ind-students").textContent).toBe("5");
    for (const k of ["paid", "pending", "overdue", "sent", "waiting"]) expect(screen.queryByTestId(`ind-${k}`), k).toBeNull();
    expect(within(screen.getByTestId("payment-strip")).queryByRole("progressbar")).toBeNull();
    // nem o desfazer dentro dos detalhes, nem "Sem canal" para todo mundo
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Aluno Exemplo Um" }));
    expect(screen.queryByRole("button", { name: "Desfazer a baixa" })).toBeNull();
    expect(screen.queryByText("Sem canal")).toBeNull();
    // o que é verdade segue: nome, RGM, vencimento e valor da conferência
    expect(within(row("Aluno Exemplo Um")).getByText("R$ 199,00")).toBeTruthy();
    expect(within(row("Aluno Exemplo Um")).getByText("10/02/2027")).toBeTruthy();
    // e nenhuma chamada de baixa saiu
    expect(api.post).not.toHaveBeenCalled();
  });

  it("no celular, os cartões também não trazem selo de situação nem baixa", async () => {
    const original = window.matchMedia;
    window.matchMedia = (query) => ({ matches: /max-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    try {
      api.get.mockImplementation(routes(admin, OLD_API));
      mount();
      await waitFor(() => expect(screen.getByRole("list", { name: "Alunos do polo" })).toBeTruthy());
      expect(screen.getByTestId("no-payment")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Dar baixa/ })).toBeNull();
      expect(screen.queryByText("Sem confirmação")).toBeNull();
    } finally { window.matchMedia = original; }
  });

  it("a ordenação por situação não é oferecida sem a situação", async () => {
    api.get.mockImplementation(routes(admin, OLD_API));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    fireEvent.mouseDown(screen.getByRole("button", { name: /Nome/ }));
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Nome", "Vencimento", "Valor"]);
  });

  it("com a situação vinda do servidor, a baixa volta, e só nos boletos que a trouxeram", async () => {
    // só o aluno 2 traz a situação; os outros seguem sem ela
    const partial = { ...OLD_API, students: OLD_API.students.map((s) => (s.id === 2 ? { ...s, billet: SAMPLE_VIEW.students[1].billet } : s)) };
    api.get.mockImplementation(routes(admin, partial));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    expect(screen.queryByTestId("no-payment")).toBeNull();
    expect(screen.getByRole("button", { name: "Dar baixa em Aluno Exemplo Dois" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dar baixa em Aluno Exemplo Três" })).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Situação" })).toBeTruthy();
  });

  it("coordenação com a situação do servidor continua sem baixa", async () => {
    api.get.mockImplementation(routes(coord, SAMPLE_VIEW));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /Dar baixa/ })).toBeNull();
    expect(screen.getByText("Pago")).toBeTruthy();
  });
});

describe("exportar CSV e o aviso 'chega na próxima atualização'", () => {
  const OLD_API = { ...SAMPLE_VIEW, students: SAMPLE_VIEW.students.map(({ billet, course, ...s }) => s) };
  // reads the file the button makes (the CSV goes out as a Blob)
  const exported = async () => {
    let blob = null;
    const create = URL.createObjectURL; const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = vi.fn((b) => { blob = b; return "blob:teste"; });
    URL.revokeObjectURL = vi.fn(); // o download revoga o endereço 10 s depois: sem isto, o timer estoura depois do teste
    HTMLAnchorElement.prototype.click = vi.fn();
    try {
      fireEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
      const text = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsText(blob); });
      return text.replace(/^﻿/, "").trim().split(/\r?\n/).map((l) => l.split(";"));
    } finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
  };

  it("sem a situação do servidor, o CSV não leva a coluna Pagamento: nem o cabeçalho nem as células", async () => {
    api.get.mockImplementation(routes(admin, OLD_API));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    const lines = await exported();
    expect(lines[0]).toEqual(["Aluno", "RGM", "Situação SIAA", "Ativo", "WhatsApp", "E-mail", "Opt-in", "Boleto", "Valor", "Vencimento"]);
    expect(lines.length).toBe(1 + OLD_API.students.length);
    for (const line of lines) expect(line.length, line.join(";")).toBe(10);
  });

  it("com a situação do servidor, o CSV leva a coluna Pagamento com o estado de cada aluno", async () => {
    api.get.mockImplementation(routes(admin, SAMPLE_VIEW));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    const lines = await exported();
    expect(lines[0][10]).toBe("Pagamento");
    const byName = Object.fromEntries(lines.slice(1).map((l) => [l[0], l[10]]));
    expect(byName).toMatchObject({ "Aluno Exemplo Um": "Pago", "Aluno Exemplo Dois": "Pendente", "Aluno Exemplo Três": "Vencido", "Aluno Exemplo Quatro": "Sem boleto" });
    for (const line of lines) expect(line.length).toBe(11);
  });

  it("counts.payment do servidor também liga a situação: polo sem boleto com situação não diz 'chega na próxima atualização'", async () => {
    const counts = { total: 0, enviados: 0, pagos: 0, pagoInformado: 0, pendentes: 0, vencidosSemConfirmacao: 0, emAnalise: 0, cancelados: 0, aguardando: 5, totalCents: 0, paidCents: 0 };
    api.get.mockImplementation(routes(admin, { ...OLD_API, counts: { ...OLD_API.counts, payment: counts } }));
    mount();
    await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
    expect(screen.queryByTestId("no-payment")).toBeNull();
    expect(screen.queryByText("A situação de pagamento chega na próxima atualização.")).toBeNull();
    expect(screen.getByTestId("ind-waiting").textContent).toBe("5");
    expect(screen.getByRole("columnheader", { name: "Situação" })).toBeTruthy();
    // sem baixa em quem não trouxe a situação do boleto
    expect(screen.queryByRole("button", { name: /Dar baixa/ })).toBeNull();
  });

  it("sem counts.payment e sem situação, continua a frase (a regra de antes)", () => {
    expect(paymentReady([], { counts: {} })).toBe(false);
    expect(paymentReady([], { counts: { payment: null } })).toBe(false);
    expect(paymentReady([], { counts: { payment: { total: 0 } } })).toBe(true);
    expect(paymentReady(buildRows(OLD_API), OLD_API)).toBe(false);
    expect(paymentReady(buildRows(SAMPLE_VIEW), SAMPLE_VIEW)).toBe(true);
  });
});
