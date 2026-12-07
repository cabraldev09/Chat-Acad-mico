import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Boletos limpos (ESP-025, T17), atrás da chave ui_v2_boletos. Dados fictícios.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve("motivo do teste")) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Billets from "../pages/Billets";
import { SAMPLE_VIEW, buildRows } from "../pages/Billets/billetStatus";
import { countsOf, mainAction, poloReason, shownRows } from "../pages/Billets/boardModel";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const polo = (id, name, extra = {}) => ({ id, name, siaaCode: "1893", selected: true, imported: true, students: 5, billets: { ok: 4, conferir: 0, bloqueado: 0, semBoleto: 1 }, batches: { rascunho: 0, aguardando: 0, aprovado: 0, concluido: 1 }, sends: { total: 4, delivered: 3, sent: 1, failed: 0, queued: 0 },
  payment: { total: 4, enviados: 3, pagos: 1, pagoInformado: 0, pendentes: 2, vencidosSemConfirmacao: 1, emAnalise: 0, cancelados: 0, aguardando: 0, totalCents: 79600, paidCents: 19900 }, ...extra });
const SUMMARY = { month: "2027-02", polos: [polo(1, "Polo Exemplo Centro"), polo(2, "Polo Exemplo Sem Codigo com um nome bem comprido", { siaaCode: "", selected: false, imported: false }), polo(3, "Polo Exemplo Norte", { selected: false })] };
const OVERVIEW = (me) => ({ polos: SUMMARY.polos.map((p) => ({ id: p.id, name: p.name, siaaCode: p.siaaCode })), me, batches: [] });
const ADMIN = { admin: true, approver: false, coordination: false };
const COORD = { admin: false, approver: false, coordination: true };
const routes = (me, view = SAMPLE_VIEW) => (url) => {
  if (url === "/billets") return Promise.resolve({ data: OVERVIEW(me) });
  if (url.startsWith("/billets/cycles/")) return Promise.resolve({ data: view });
  if (/\/summary$/.test(url)) return Promise.resolve({ data: SUMMARY });
  return Promise.resolve({ data: {} });
};
const mount = (uiV2 = { boletos: true }, user = { id: 1, profile: "admin", queues: [] }) => render(
  <ThemeProvider theme={theme}><AuthContext.Provider value={{ user }}>
    <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}><MemoryRouter initialEntries={["/boletos"]}><Billets /></MemoryRouter></CompanyContext.Provider>
  </AuthContext.Provider></ThemeProvider>
);
const openPolo = async (name = "Polo Exemplo Centro") => {
  await waitFor(() => expect(screen.getByRole("table", { name: "Polos do mês" })).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name }));
  await waitFor(() => expect(screen.getByTestId("students-panel")).toBeTruthy());
};
const chip = (name) => within(screen.getByRole("group", { name: "Situação" })).getByRole("button", { name });
const names = () => within(screen.getByRole("list", { name: "Alunos do polo" })).getAllByRole("listitem").map((i) => i.textContent.match(/Aluno Exemplo (Um|Dois|Três|Quatro|Cinco)/)[0]);
const row = (name) => within(screen.getByRole("list", { name: "Alunos do polo" })).getByText(name).closest("[role=listitem]");

describe("regras da tela limpa", () => {
  it("contagens dos filtros = linhas mostradas, e ninguém fica fora de todos os filtros", () => {
    const rows = buildRows(SAMPLE_VIEW);
    const c = countsOf(rows);
    expect(c).toMatchObject({ todos: 5, pago: 1, avencer: 2, vencido: 1, fora: 1, informado: 0, analise: 0 });
    for (const key of Object.keys(c)) expect(shownRows(rows, { filter: key }).length, key).toBe(c[key]);
    expect(c.pago + c.avencer + c.vencido + c.fora + c.informado + c.analise).toBe(c.todos);
  });
  it("uma ação por linha, conforme a situação e quem olha", () => {
    const rows = buildRows(SAMPLE_VIEW);
    const of = (i, who) => mainAction(rows[i], { admin: true, paymentReady: true, paymentOn: true, ...who });
    expect(of(1)).toBe("baixa");
    expect(of(0)).toBe("pdf");
    expect(of(3)).toBe("pendencia");
    expect(of(1, { admin: false })).toBe("pdf");
    expect(of(1, { admin: false, noPdf: true })).toBeNull();
    expect(of(1, { paymentOn: false })).toBe("pdf");
    expect(mainAction({ ...rows[1], billet: { ...rows[1].billet, check: "conferir" } }, { admin: true, paymentReady: true, paymentOn: true })).toBe("conferir");
    expect(poloReason({ siaaCode: "", selected: true })).toMatch(/código SIAA/);
    expect(poloReason({ siaaCode: "1", selected: false })).toMatch(/fora do envio/);
    expect(poloReason({ siaaCode: "1", selected: true })).toBe("");
  });
});

describe("chave desligada: a tela de sempre", () => {
  it("cartões dos polos, faixa de indicadores e a tabela de antes", async () => {
    api.get.mockImplementation(routes(ADMIN));
    mount({ boletos: false });
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId("payment-strip")).toBeTruthy());
    expect(screen.queryByTestId("board-top")).toBeNull();
    expect(screen.queryByRole("table", { name: "Polos do mês" })).toBeNull();
  });
});

describe("chave ligada", () => {
  it("com mais de um polo abre em Todos: tabela com nome inteiro e o motivo de quem está fora, sem cartões", async () => {
    api.get.mockImplementation(routes(ADMIN));
    mount();
    await waitFor(() => expect(screen.getByRole("table", { name: "Polos do mês" })).toBeTruthy());
    expect(screen.queryByTestId("polo-cards")).toBeNull();
    const table = screen.getByRole("table", { name: "Polos do mês" });
    expect(within(table).getByText("Polo Exemplo Sem Codigo com um nome bem comprido")).toBeTruthy();
    expect(within(table).getByText("Falta o código SIAA deste polo")).toBeTruthy();
    expect(within(table).getByText("Este polo está fora do envio deste mês")).toBeTruthy();
    // sem polo escolhido não há pedido do mês de um polo
    expect(api.get.mock.calls.filter(([u]) => u.startsWith("/billets/cycles/"))).toEqual([]);
  });

  it("escolher o polo mostra o resumo curto e a lista; o motivo aparece na tela principal", async () => {
    api.get.mockImplementation(routes(ADMIN));
    mount();
    await openPolo("Polo Exemplo Sem Codigo com um nome bem comprido");
    expect(screen.getByTestId("polo-reason").textContent).toContain("Falta o código SIAA deste polo");
    expect(screen.getByTestId("board-summary").textContent).toMatch(/1 de 4 pagos/);
    expect(names().length).toBe(5);
  });

  it("filtro por situação, busca e CSV com as mesmas linhas da tela", async () => {
    api.get.mockImplementation(routes(ADMIN));
    mount();
    await openPolo();
    expect(chip("Todos (5)").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(chip("A vencer (2)"));
    expect([...names()].sort()).toEqual(["Aluno Exemplo Cinco", "Aluno Exemplo Dois"]);
    let blob = null;
    const create = URL.createObjectURL; const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = vi.fn((b) => { blob = b; return "blob:teste"; });
    URL.revokeObjectURL = vi.fn(); // o download revoga o endereço 10 s depois: sem isto, o timer estoura depois do teste
    HTMLAnchorElement.prototype.click = vi.fn();
    try {
      fireEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
      const text = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsText(blob); });
      const lines = text.replace(/^﻿/, "").trim().split(/\r?\n/);
      expect(lines.length).toBe(1 + 2);
      expect(lines.slice(1).map((l) => l.split(";")[0]).sort()).toEqual(["Aluno Exemplo Cinco", "Aluno Exemplo Dois"]);
    } finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
    fireEvent.change(screen.getByLabelText("Buscar aluno por nome ou RGM"), { target: { value: "zzz" } });
    expect(screen.getByText("Nenhum aluno com esse filtro")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(names().length).toBe(5);
  });

  const sheet = (name) => screen.getByRole("dialog", { name: `Boleto de ${name}` });
  const events = { events: [{ field: "payStatus", from: "nao_verificado", to: "pago", actor: { id: 1, name: "Admin Exemplo" }, origin: "manual", reason: "comprovante conferido", at: "2027-02-08T15:00:00Z" }] };

  it("dar baixa é a ação da linha; o painel do aluno guarda o resto (ajustar, opt-in, cobrar, desfazer), o envio e o histórico", async () => {
    api.get.mockImplementation((url) => (/\/events$/.test(url) ? Promise.resolve({ data: events }) : routes(ADMIN)(url)));
    mount();
    await openPolo();
    expect(within(row("Aluno Exemplo Dois")).getByRole("button", { name: "Dar baixa: Aluno Exemplo Dois" })).toBeTruthy();
    expect(within(row("Aluno Exemplo Um")).queryByRole("button", { name: /Dar baixa/ })).toBeNull();
    fireEvent.click(within(row("Aluno Exemplo Um")).getByRole("button", { name: "Mais opções de Aluno Exemplo Um" }));
    const panel = sheet("Aluno Exemplo Um");
    for (const action of ["Ajustar", "Retirar opt-in", "Cobrar", "Desfazer a baixa", "Abrir PDF"]) expect(within(panel).getByRole("button", { name: action }), action).toBeTruthy();
    for (const part of ["EnvioEntregue", "Enviado em", "CanalTutor (QR)"]) expect(panel.textContent, part).toContain(part);
    await waitFor(() => expect(within(panel).getByText(/comprovante conferido/)).toBeTruthy());
    expect(api.get).toHaveBeenCalledWith("/billets/items/11/events");
  });

  it("o painel abre pelo nome, fecha com Esc e pelo botão; vencido diz que não quer dizer que não pagou", async () => {
    api.get.mockImplementation((url) => (/\/events$/.test(url) ? Promise.resolve({ data: { events: [] } }) : routes(ADMIN)(url)));
    mount();
    await openPolo();
    fireEvent.click(within(row("Aluno Exemplo Três")).getByText("Aluno Exemplo Três"));
    expect(sheet("Aluno Exemplo Três").textContent).toMatch(/não quer dizer que o aluno não pagou/);
    await waitFor(() => expect(screen.getByText("Nenhuma mudança registrada neste boleto.")).toBeTruthy());
    fireEvent.keyDown(sheet("Aluno Exemplo Três"), { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Boleto de/ })).toBeNull());
    fireEvent.click(within(row("Aluno Exemplo Dois")).getByText("Aluno Exemplo Dois"));
    fireEvent.click(screen.getByRole("button", { name: "Fechar o painel do aluno" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Boleto de/ })).toBeNull());
  });

  it("dar baixa de dentro do painel abre a janela de sempre", async () => {
    api.get.mockImplementation((url) => (/\/events$/.test(url) ? Promise.resolve({ data: { events: [] } }) : routes(ADMIN)(url)));
    mount();
    await openPolo();
    fireEvent.click(within(row("Aluno Exemplo Dois")).getByText("Aluno Exemplo Dois"));
    fireEvent.click(within(sheet("Aluno Exemplo Dois")).getByRole("button", { name: "Dar baixa" }));
    expect(screen.getByRole("dialog", { name: "Dar baixa no boleto" })).toBeTruthy();
  });

  it("coordenação e secretaria: painel sem baixa nem histórico; a secretaria sem valor e sem PDF", async () => {
    for (const [who, desk] of [[COORD, false], [{ admin: false, approver: false, coordination: false, billetDesk: true }, true]]) {
      api.get.mockImplementation(routes(who));
      mount();
      await openPolo();
      fireEvent.click(within(row("Aluno Exemplo Dois")).getByText("Aluno Exemplo Dois"));
      const panel = sheet("Aluno Exemplo Dois");
      expect(within(panel).queryByRole("button", { name: "Dar baixa" })).toBeNull();
      expect(within(panel).queryByRole("region", { name: "Histórico do boleto" })).toBeNull();
      if (desk) { expect(within(panel).queryByRole("button", { name: "Abrir PDF" })).toBeNull(); expect(panel.textContent).not.toMatch(/R\$/); }
      expect(api.get.mock.calls.some(([u]) => /\/events$/.test(u))).toBe(false);
      cleanup();
      api.get.mockClear();
    }
  });

  it("coordenação: sem baixa nem importação; a ajuda explica que vencido não quer dizer que não pagou", async () => {
    api.get.mockImplementation(routes(COORD));
    mount();
    await openPolo();
    expect(screen.queryByRole("button", { name: /^Dar baixa/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Preparar envio" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ajuda sobre os boletos" }));
    expect(screen.getByText(/Não quer dizer que o aluno não pagou/)).toBeTruthy();
  });

  it("a secretaria vê só a situação: sem valor e sem PDF", async () => {
    api.get.mockImplementation(routes({ admin: false, approver: false, coordination: false, billetDesk: true }));
    mount();
    await openPolo();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Abrir PDF/ })).toBeNull();
  });

  it("sem a situação do servidor não há filtros de pagamento nem baixa", async () => {
    const old = { ...SAMPLE_VIEW, students: SAMPLE_VIEW.students.map(({ billet, ...s }) => s) };
    api.get.mockImplementation(routes(ADMIN, old));
    mount();
    await openPolo();
    expect(screen.queryByRole("group", { name: "Situação" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Dar baixa/ })).toBeNull();
    expect(screen.getByText("A situação de pagamento chega na próxima atualização.")).toBeTruthy();
  });

  it("tutor (403 na área): a tela dele é a de sempre, só com os próprios alunos, sem filtro de pagamento, valor ou vencimento", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/billets") return Promise.reject(Object.assign(new Error("403"), { response: { status: 403 } }));
      if (url === "/billets/mine") return Promise.resolve({ data: { month: "2027-02", students: [{ name: "Aluno do Tutor", state: "enviado" }] } });
      return Promise.resolve({ data: {} });
    });
    mount();
    await waitFor(() => expect(screen.getByText("Boletos dos meus alunos")).toBeTruthy());
    expect(screen.queryByTestId("board-top")).toBeNull();
    expect(screen.queryByRole("group", { name: "Situação" })).toBeNull();
    expect(screen.queryByText(/R\$|Vencimento|Pago/)).toBeNull();
    // no month of a polo is asked for (the summary request is the same as always and the server refuses it to a tutor)
    expect(api.get.mock.calls.some(([u]) => u.startsWith("/billets/cycles/"))).toBe(false);
  });

  it("no celular a linha vira cartão sem perder a ação", async () => {
    const original = window.matchMedia;
    window.matchMedia = (query) => ({ matches: /max-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    try {
      api.get.mockImplementation(routes(ADMIN));
      mount();
      await openPolo();
      expect(within(row("Aluno Exemplo Dois")).getByRole("button", { name: "Dar baixa: Aluno Exemplo Dois" })).toBeTruthy();
    } finally { window.matchMedia = original; }
  });
});

describe("revisão do #443: dados por aluno, ordenação, aviso de dado parcial e secretaria só com a situação", () => {
  const DESK = { admin: false, approver: false, coordination: false, billetDesk: true };
  const sheet = (name) => screen.getByRole("dialog", { name: `Boleto de ${name}` });
  const csvLines = async () => {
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
  const pickSort = (label) => { fireEvent.mouseDown(screen.getByRole("button", { name: /Nome|Situação|Vencimento|Valor/ })); fireEvent.click(screen.getByRole("option", { name: label })); };

  it("cada aluno mostra curso, valor, vencimento, envio e canal, na linha e no painel", async () => {
    api.get.mockImplementation(routes(ADMIN));
    mount();
    await openPolo();
    const line = row("Aluno Exemplo Um").textContent;
    for (const part of ["Curso Exemplo A", "Vence 10/02/2027", "R$ 199,00", "Envio: Entregue", "Canal: Tutor (QR)"]) expect(line, part).toContain(part);
    fireEvent.click(within(row("Aluno Exemplo Um")).getByRole("button", { name: "Mais opções de Aluno Exemplo Um" }));
    for (const label of ["Curso", "Valor", "Vencimento", "Envio", "Canal"]) expect(within(sheet("Aluno Exemplo Um")).getAllByText(label).length, label).toBeGreaterThan(0);
  });

  it("ordena por nome, situação, vencimento e valor, nas duas direções, e o CSV sai na ordem da tela", async () => {
    api.get.mockImplementation(routes(ADMIN));
    mount();
    await openPolo();
    expect(names()[0]).toBe("Aluno Exemplo Cinco");
    pickSort("Vencimento");
    expect(names().slice(0, 2)).toEqual(["Aluno Exemplo Três", "Aluno Exemplo Um"]);
    expect(names().slice(-1)).toEqual(["Aluno Exemplo Quatro"]);
    const lines = await csvLines();
    expect(lines.slice(1).map((l) => l[0])).toEqual(names());
    fireEvent.click(screen.getByRole("button", { name: /Ordem crescente/ }));
    expect(names()[0]).toBe("Aluno Exemplo Dois");
    pickSort("Situação");
    expect(names().length).toBe(5);
  });

  it("Todos os polos avisa quando algum polo ainda não tem dado de pagamento", async () => {
    const partial = { ...SUMMARY, polos: [SUMMARY.polos[0], { ...SUMMARY.polos[1], payment: undefined }, SUMMARY.polos[2]] };
    api.get.mockImplementation((url) => (/\/summary$/.test(url) ? Promise.resolve({ data: partial }) : routes(ADMIN)(url)));
    mount();
    await waitFor(() => expect(screen.getByTestId("board-summary").textContent).toContain("Alguns polos ainda não têm dados de pagamento."));
    cleanup();
    api.get.mockImplementation(routes(ADMIN));
    mount();
    await waitFor(() => expect(screen.getByTestId("board-summary")).toBeTruthy());
    expect(screen.getByTestId("board-summary").textContent).not.toContain("Alguns polos");
  });

  it("secretaria com dois polos ou mais: nenhum valor em Todos, na lista, no painel nem no CSV", async () => {
    api.get.mockImplementation(routes(DESK));
    mount();
    await waitFor(() => expect(screen.getByRole("table", { name: "Polos do mês" })).toBeTruthy());
    expect(screen.getByTestId("board-summary").textContent).toMatch(/pagos/);
    expect(document.body.textContent).not.toMatch(/R\$/);
    await openPolo();
    expect(document.body.textContent).not.toMatch(/R\$|Vence \d/);
    fireEvent.click(within(row("Aluno Exemplo Um")).getByRole("button", { name: "Mais opções de Aluno Exemplo Um" }));
    const panel = sheet("Aluno Exemplo Um");
    expect(within(panel).queryByText("Valor")).toBeNull();
    expect(within(panel).queryByText("Vencimento")).toBeNull();
    expect(panel.textContent).not.toMatch(/R\$/);
    fireEvent.click(within(panel).getByRole("button", { name: "Fechar o painel do aluno" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const lines = await csvLines();
    expect(lines[0]).not.toContain("Valor");
    expect(lines[0]).not.toContain("Vencimento");
    for (const line of lines) { expect(line.length).toBe(lines[0].length); expect(line.join(";")).not.toMatch(/199,00|\d{2}\/\d{2}\/2027/); }
    fireEvent.mouseDown(screen.getByRole("button", { name: /Nome/ }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Nome", "Situação"]);
  });

  it("secretaria na tela de sempre: a faixa e os cartões também sem valores", async () => {
    api.get.mockImplementation(routes(DESK));
    mount({ boletos: false });
    await waitFor(() => expect(screen.getByTestId("payment-strip")).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    expect(screen.getByTestId("payment-strip").textContent).not.toMatch(/R\$/);
    expect(screen.getByTestId("polo-cards").textContent).not.toMatch(/R\$/);
  });
});

describe("aba Lotes", () => {
  const DESK = { admin: false, approver: false, coordination: false, billetDesk: true };
  const BATCH = { id: 7, kind: "mensal", month: "2027-02", status: "aprovado", polo: "Polo Exemplo Centro", summary: { students: 1, totalCents: 19900, channel: "qr_tutor", qr: 1 }, history: [],
    items: [{ billetId: 11, name: "Aluno Exemplo Um", amountCents: 19900, dueDate: "2027-02-10", whatsapp: "qr" }], sample: [{ text: "Seu boleto de R$ 199,00 vence em 10/02/2027.", channels: ["WhatsApp"] }] };
  const VIEW = { ...SAMPLE_VIEW, batches: [{ id: 7, kind: "mensal", status: "aprovado", students: 1, totalCents: 19900 }] };
  const PANEL = { started: false, tutors: [{ tutorId: 1, tutor: "Tutor Exemplo", counts: { pendente: 1, enviado: 0, falhou: 0, sem_canal: 0 }, estimate: { days: 1, finish: "2027-02-08", late: true } }], semCanal: [] };
  const open = async (me) => {
    api.get.mockImplementation((url) => {
      if (url === "/billets/batches/7") return Promise.resolve({ data: BATCH });
      if (url === "/billets/batches/7/panel") return Promise.resolve({ data: PANEL });
      return routes(me, VIEW)(url);
    });
    mount();
    await openPolo();
    fireEvent.click(screen.getByRole("button", { name: me.admin ? "Preparar envio" : "Envio do mês" }));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Passos do envio" })).getByRole("button", { name: /Lotes/ }));
    const line = screen.getByRole("button", { name: "Lote 7" }).parentElement.textContent;
    fireEvent.click(screen.getByRole("button", { name: "Lote 7" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog.textContent).toContain("Por tutor"));
    return { line, dialog };
  };

  it("a secretaria não vê total, valor, vencimento nem a amostra da mensagem", async () => {
    const { line, dialog } = await open(DESK);
    expect(line).toContain("1 aluno(s)");
    expect(line).not.toMatch(/R\$/);
    expect(dialog.textContent).toContain("Aluno Exemplo Um");
    expect(dialog.textContent).not.toMatch(/R\$|\(10\/02\/2027\)|Como a mensagem fica/);
    expect(within(dialog).queryByRole("columnheader", { name: "Valor" })).toBeNull();
    expect(within(dialog).queryByRole("columnheader", { name: "Vencimento" })).toBeNull();
    expect(within(dialog).queryByText("Total", { selector: "div, span" })).toBeNull();
  });

  it("o administrador continua vendo tudo no lote", async () => {
    const { line, dialog } = await open(ADMIN);
    expect(line).toMatch(/R\$\s199,00/);
    for (const part of ["Total", "Valor", "Vencimento", "Como a mensagem fica", "(10/02/2027)"]) expect(dialog.textContent, part).toContain(part);
  });
});

describe("PR 3: Preparar envio, pendências e Ajustes", () => {
  const DESK = { admin: false, approver: false, coordination: false, billetDesk: true };
  const PENDING = [{ studentId: 2, reason: "sem contato (WhatsApp e e-mail)" }, { studentId: 2, reason: "sem opt-in e sem e-mail" }, { studentId: 5, reason: "sem boleto" }];
  const VIEW = { ...SAMPLE_VIEW, pending: PENDING, counts: { ...SAMPLE_VIEW.counts, semBoleto: 1 }, batches: [{ id: 7, kind: "mensal", status: "rascunho", students: 1, totalCents: 19900 }, { id: 8, kind: "mensal", status: "aguardando", students: 1, totalCents: 19900 }] };
  const WITHOUT = { count: 1, withoutRgm: 0, students: [{ id: 5, rgm: "100005", name: "Aluno Exemplo Cinco", state: "sem_pdf" }] };
  const serve = (me, view = VIEW) => api.get.mockImplementation((url) => {
    if (url.endsWith("/without-pdf")) return Promise.resolve({ data: WITHOUT });
    if (url === "/billets/windows") return Promise.resolve({ data: { windows: [] } });
    if (url === "/billets/senders") return Promise.resolve({ data: { senders: [] } });
    if (/^\/billets\/months\/.*\/polos$/.test(url)) return Promise.resolve({ data: { month: "2027-02", polos: [] } });
    return routes(me, view)(url);
  });
  const steps = () => within(screen.getByRole("navigation", { name: "Passos do envio" })).getAllByRole("listitem").map((i) => i.textContent);
  const menu = () => { fireEvent.click(screen.getByRole("button", { name: "Ajustes" })); return screen.getAllByRole("menuitem").map((i) => i.textContent); };

  it("não há mais abas; Preparar envio traz os três passos com o que falta e volta aos alunos", async () => {
    serve(ADMIN);
    mount();
    await openPolo();
    expect(screen.queryByRole("tab")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Preparar envio" }));
    expect(steps()).toEqual(["1. Importar1 ativo(s) sem boleto", "2. Conferir PDFsnada a conferir", "3. Lotes1 em rascunho, 1 aguardando aprovação"]);
    expect(screen.getByRole("button", { name: "Relação do SIAA" })).toBeTruthy();
    expect(screen.queryByTestId("students-panel")).toBeNull();
    expect(screen.queryByRole("group", { name: "Situação" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Conferir PDFs/ }));
    expect(screen.getByText("Nenhum PDF para conferir.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Lotes/ }));
    expect(screen.getByRole("button", { name: "Lote 7" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar aos alunos" }));
    expect(screen.getByTestId("students-panel")).toBeTruthy();
  });

  it("cada perfil vê só os passos e os ajustes que já via nas abas", async () => {
    for (const [me, expected, items] of [[COORD, ["1. Conferir PDFs", "2. Lotes"], ["Janelas do SIAA"]], [DESK, ["1. Lotes"], ["Janelas do SIAA"]]]) {
      serve(me);
      mount();
      await openPolo();
      expect(menu()).toEqual(items);
      cleanup();
      mount();
      await openPolo();
      fireEvent.click(screen.getByRole("button", { name: "Envio do mês" }));
      expect(steps().map((t, i) => t.startsWith(expected[i]))).toEqual(expected.map(() => true));
      cleanup();
    }
  });

  it("pendências: o aviso filtra a lista, mostra o motivo de cada aluno e os RGMs sem PDF; o CSV segue a lista", async () => {
    serve(ADMIN);
    mount();
    await openPolo();
    expect(screen.getByTestId("polo-pending").textContent).toContain("3 pendência(s) em 2 aluno(s).");
    fireEvent.click(screen.getByRole("button", { name: "Ver pendências" }));
    expect(names().sort()).toEqual(["Aluno Exemplo Cinco", "Aluno Exemplo Dois"]);
    expect(row("Aluno Exemplo Dois").textContent).toContain("Pendência: sem contato (WhatsApp e e-mail); sem opt-in e sem e-mail");
    await waitFor(() => expect(screen.getByTestId("sem-pdf").textContent).toContain("RGMs ativos sem PDF (1)"));
    fireEvent.click(screen.getByRole("button", { name: "Mostrar todos os alunos" }));
    expect(names().length).toBe(5);
    expect(screen.queryByTestId("sem-pdf")).toBeNull();
  });

  it("sem pendências, os RGMs sem PDF continuam alcançáveis", async () => {
    serve(ADMIN, SAMPLE_VIEW);
    mount();
    await openPolo();
    fireEvent.click(screen.getByRole("button", { name: "RGMs sem PDF" }));
    expect(screen.getByText("Nenhuma pendência.")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("sem-pdf")).toBeTruthy());
  });

  it("Ajustes abre Polos e números e as Janelas, também a partir de Todos os polos", async () => {
    serve(ADMIN);
    mount();
    await waitFor(() => expect(screen.getByRole("table", { name: "Polos do mês" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Preparar envio" })).toBeNull();
    expect(menu()).toEqual(["Polos e números", "Janelas do SIAA"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Janelas do SIAA" }));
    await waitFor(() => expect(screen.getByTestId("collect-windows")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Voltar aos polos" }));
    expect(screen.getByRole("table", { name: "Polos do mês" })).toBeTruthy();
  });

  it("chave desligada: as abas de sempre", async () => {
    serve(ADMIN);
    mount({ boletos: false });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Janelas do SIAA" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Preparar envio" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ajustes" })).toBeNull();
  });
});

describe("PR 4: estados vazios com ação e os textos no ?", () => {
  const EMPTY = { ...SAMPLE_VIEW, cycle: null, students: [], billets: [], pending: [], batches: [] };
  const DESK = { admin: false, approver: false, coordination: false, billetDesk: true };
  const serve = (me, view = EMPTY) => api.get.mockImplementation((url) => {
    if (url === "/billets/windows") return Promise.resolve({ data: { windows: [], settings: { max: 3 } } });
    if (url === "/billets/senders") return Promise.resolve({ data: { senders: [] } });
    if (/^\/billets\/months\/.*\/polos$/.test(url)) return Promise.resolve({ data: { month: "2027-02", term: "2027/1", polos: [] } });
    return routes(me, view)(url);
  });
  const open = async (name) => {
    await waitFor(() => expect(screen.getByRole("table", { name: "Polos do mês" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name }));
    await waitFor(() => expect(screen.getByText("Nada importado para este mês.")).toBeTruthy());
  };
  const NO_CODE = "Polo Exemplo Sem Codigo com um nome bem comprido";

  it("polo sem código SIAA mostra o motivo na tela principal, mesmo sem nada importado, com o caminho para quem pode", async () => {
    serve(ADMIN);
    mount();
    await open(NO_CODE);
    expect(screen.getByTestId("polo-reason").textContent).toContain("Falta o código SIAA deste polo");
    expect(screen.getByRole("button", { name: "Preencher o código" })).toBeTruthy();
    cleanup();
    serve(COORD);
    mount(undefined, { id: 2, profile: "user", queues: [] });
    await open(NO_CODE);
    expect(screen.getByTestId("polo-reason").textContent).toContain("Falta o código SIAA deste polo");
    expect(screen.queryByRole("button", { name: "Preencher o código" })).toBeNull();
  });

  it("polo fora do envio leva o administrador a Polos e números", async () => {
    serve(ADMIN);
    mount();
    await open("Polo Exemplo Norte");
    expect(screen.getByTestId("polo-reason").textContent).toContain("Este polo está fora do envio deste mês");
    fireEvent.click(within(screen.getByTestId("polo-reason")).getByRole("button", { name: "Polos e números" }));
    expect(screen.getByRole("navigation", { name: "Ajustes dos boletos" })).toBeTruthy();
  });

  it("nada importado: o administrador tem Importar; os demais pedem à administração", async () => {
    serve(ADMIN);
    mount();
    await open("Polo Exemplo Centro");
    fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    expect(screen.getByRole("navigation", { name: "Passos do envio" })).toBeTruthy();
    for (const me of [COORD, DESK]) {
      cleanup();
      serve(me);
      mount();
      await open("Polo Exemplo Centro");
      expect(screen.getByText("Peça à administração para importar os boletos deste polo.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Importar" })).toBeNull();
    }
  });

  it("os parágrafos vão para o ?; na tela fica a linha que evita erro", async () => {
    serve(ADMIN);
    mount();
    await open("Polo Exemplo Centro");
    fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Ajuda: Relações do SIAA" })).toBeTruthy());
    expect(screen.getByText("O arquivo e o CPF não vão ao servidor.")).toBeTruthy();
    expect(screen.getByText("Polo não marcado não recebe nada.")).toBeTruthy();
    expect(screen.queryByText(/O sistema lê o RGM, o valor e o vencimento/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ajuda: Importar" }));
    expect(within(screen.getByRole("dialog", { name: "Ajuda: Importar" })).getByText(/O sistema lê o RGM, o valor e o vencimento/)).toBeTruthy();
    cleanup();
    serve(ADMIN);
    mount();
    await waitFor(() => expect(screen.getByRole("button", { name: "Ajustes" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Ajustes" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Janelas do SIAA" }));
    await waitFor(() => expect(screen.getByText("O CRM não aprova o acesso ao SIAA.")).toBeTruthy());
    expect(screen.queryByText(/Perto do começo da janela/)).toBeNull();
  });

  it("chave desligada: os parágrafos de sempre, sem ? por área", async () => {
    serve(ADMIN);
    mount({ boletos: false });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Janelas do SIAA" })).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Janelas do SIAA" }));
    await waitFor(() => expect(screen.getByText(/Perto do começo da janela/)).toBeTruthy());
    expect(screen.queryByRole("button", { name: /^Ajuda:/ })).toBeNull();
  });
});

describe("histórico do painel depois da baixa", () => {
  it("com o painel aberto, dar a baixa relê o histórico", async () => {
    const paid = { ...SAMPLE_VIEW, students: SAMPLE_VIEW.students.map((st) => (st.id === 2 ? { ...st, billet: { ...st.billet, situation: "pago", payStatus: "pago", paidAt: "2027-02-12", paidSource: "manual" } } : st)) };
    let done = false;
    api.get.mockImplementation((url) => {
      if (/\/events$/.test(url)) return Promise.resolve({ data: { events: done ? [{ at: "2027-02-12T14:00:00Z", field: "payStatus", to: "pago", reason: "comprovante novo" }] : [] } });
      return routes(ADMIN, done ? paid : SAMPLE_VIEW)(url);
    });
    api.post.mockImplementation(() => { done = true; return Promise.resolve({ data: {} }); });
    mount();
    await openPolo();
    fireEvent.click(within(row("Aluno Exemplo Dois")).getByRole("button", { name: "Mais opções de Aluno Exemplo Dois" }));
    const panel = screen.getByRole("dialog", { name: "Boleto de Aluno Exemplo Dois" });
    await waitFor(() => expect(panel.textContent).toContain("Nenhuma mudança registrada neste boleto."));
    fireEvent.click(within(panel).getByRole("button", { name: "Dar baixa" }));
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "comprovante novo" } });
    const ask = screen.getByLabelText(/Motivo/).closest("[role=dialog]");
    fireEvent.click(within(ask).getByRole("button", { name: "Dar baixa" }));
    await waitFor(() => expect(panel.textContent).toContain("comprovante novo"));
  });
});
