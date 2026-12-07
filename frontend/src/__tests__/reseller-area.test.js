import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router, Route } from "react-router-dom";
import { createMemoryHistory } from "history";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));
vi.mock("../components/MainContainer", () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock("../hooks/useUiV2", () => ({ default: vi.fn() }));
vi.mock("../context/Company/CompanyContext", () => ({ useCompany: () => ({ loaded: true, company: {} }) }));

import api from "../services/api";
import useUiV2 from "../hooks/useUiV2";
import { confirmDialog } from "../components/ConfirmDialog";
import { AuthContext } from "../context/Auth/AuthContext";
import Revenda from "../pages/Revenda";
import { buildMenu, flatMenu } from "../layout/menuModel";
import { filterClients, pendingOf, situationOf } from "../pages/Revenda/model";

// T16: a área própria da revenda (dados fictícios)
const ADMIN = { id: 1, profile: "admin", role: "admin" };
const clients = [
  { cliente: "escola-norte", dominio: "escola-norte.exemplo.test", plano: "completo", estado: "ativo", saude: "ok", criadoEm: "2027-01-10T12:00:00Z", metricas: { polos: 3, usuarios: 12, conexoes: 2, conexoesLigadas: 1, mensagensNoMes: 1500, iaTokensNoMes: 20000, versao: "abc1234" } },
  { cliente: "colegio-sul", dominio: "colegio-sul.exemplo.test", plano: "basico", estado: "suspenso", saude: "ok", metricas: null },
  { cliente: "curso-leste", dominio: "curso-leste.exemplo.test", plano: "basico", estado: "ativo", saude: "erro", metricas: null },
];
const billing = { mes: "x", cobrancaLigada: true, clientes: [{ cliente: "escola-norte", configurado: true, mensalidade: 600, total: 611.73, situacao: "paga", fatura: { billetLink: "https://boleto.exemplo.test/1", dueDate: "2027-02-10T00:00:00Z" } }] };
let answers;
const mount = (path = "/revenda/clientes", user = ADMIN) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<ThemeProvider theme={createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } })}><AuthContext.Provider value={{ user }}><Router history={history}><Route path="/revenda" component={Revenda} /></Router></AuthContext.Provider></ThemeProvider>);
  return history;
};

beforeEach(() => {
  useUiV2.mockReturnValue(true);
  answers = { "/revenda/acesso": { dono: true }, "/revenda/clientes": { ativo: true, clientes: clients, pedidos: [] }, "/revenda/apuracao": billing };
  api.get.mockImplementation((url) => (url in answers ? Promise.resolve({ data: answers[url] }) : Promise.resolve({ data: null })));
  api.post.mockResolvedValue({ data: { aviso: "Pedido registrado." } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("quem vê", () => {
  it("chave desligada: volta a Configurações sem perguntar nada ao servidor", () => {
    useUiV2.mockReturnValue(false);
    const history = mount();
    expect(history.location.pathname + history.location.search).toBe("/configuracoes?secao=revenda");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("administrador que não é dono: só o aviso, sem pedir a lista", async () => {
    answers["/revenda/acesso"] = { dono: false };
    mount();
    expect(await screen.findByText("Este painel é só do dono da revenda.")).toBeTruthy();
    expect(api.get).not.toHaveBeenCalledWith("/revenda/clientes");
    expect(screen.queryByRole("navigation", { name: "Revenda" })).toBeNull();
  });

  it("o item do menu só existe para o dono", () => {
    const ids = (reseller) => flatMenu(buildMenu({ user: ADMIN, whatsApps: [], company: {}, reseller })).map((i) => i.id);
    expect(ids(true)).toContain("revenda");
    expect(ids(false)).not.toContain("revenda");
  });
});

describe("clientes", () => {
  it("diz a situação em texto, mostra mensalidade e fatura, e filtra", async () => {
    mount();
    const north = within(await screen.findByTestId("rv-client-escola-norte"));
    expect(north.getByText("No ar")).toBeTruthy();
    expect(north.getByText("Completo")).toBeTruthy();
    await waitFor(() => expect(north.getByText("paga")).toBeTruthy());
    expect(north.getByText(/R\$\s?600,00/)).toBeTruthy();
    expect(within(screen.getByTestId("rv-client-colegio-sul")).getByText("Suspenso")).toBeTruthy();
    expect(within(screen.getByTestId("rv-client-curso-leste")).getByText("Fora do ar")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Situação"), { target: { value: "suspenso" } });
    expect(screen.queryByTestId("rv-client-escola-norte")).toBeNull();
    fireEvent.change(screen.getByLabelText("Situação"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "leste" } });
    expect(screen.getByTestId("rv-client-curso-leste")).toBeTruthy();
    expect(screen.queryByTestId("rv-client-escola-norte")).toBeNull();
  });

  it("suspender e reativar pedem confirmação com o nome e dizem que nada é apagado", async () => {
    confirmDialog.mockResolvedValueOnce(false);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Suspender escola-norte" }));
    await waitFor(() => expect(confirmDialog).toHaveBeenCalledTimes(1));
    expect(confirmDialog.mock.calls[0][0].title).toBe("Suspender escola-norte?");
    expect(confirmDialog.mock.calls[0][0].message).toContain("Nada é apagado");
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reativar colegio-sul" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/revenda/clientes/colegio-sul/reativar"));
  });

  it("pedido sem resultado aparece como em andamento e trava o botão", async () => {
    answers["/revenda/clientes"] = { ativo: true, clientes: clients, pedidos: [{ id: "p1", acao: "suspender", cliente: "escola-norte", pedidoEm: "2027-02-01T10:00:00Z" }] };
    mount();
    const row = within(await screen.findByTestId("rv-client-escola-norte"));
    expect(row.getByText("Pedido de suspensão em andamento")).toBeTruthy();
    expect(row.getByRole("button", { name: "Suspender escola-norte" }).disabled).toBe(true);
  });

  it("vazio, erro e painel não configurado", async () => {
    answers["/revenda/clientes"] = { ativo: false, clientes: [], pedidos: [] };
    mount();
    expect(await screen.findByText("Nenhum cliente")).toBeTruthy();
    expect(screen.getByText(/ainda não está ligado neste servidor/)).toBeTruthy();
    cleanup();
    api.get.mockImplementation((url) => (url === "/revenda/clientes" ? Promise.reject(new Error("fora")) : Promise.resolve({ data: answers[url] })));
    mount();
    expect(await screen.findByRole("button", { name: /tentar de novo/i })).toBeTruthy();
  });

  it("detalhe: resumo, cobrança com o boleto e ações; cliente que não existe é dito", async () => {
    mount("/revenda/clientes/escola-norte");
    expect(await screen.findByText("abc1234")).toBeTruthy();
    expect(screen.getByText("1 de 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Cobrança" }));
    const link = await screen.findByRole("link", { name: "Abrir o boleto" });
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    fireEvent.click(screen.getByRole("tab", { name: "Ações" }));
    fireEvent.click(screen.getByRole("button", { name: "Suspender" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/revenda/clientes/escola-norte/suspender"));
    cleanup();
    mount("/revenda/clientes/nao-existe");
    expect(await screen.findByText("Cliente não encontrado")).toBeTruthy();
  });

  it("novo cliente em passos: nome repetido ou inválido barra no 1º; voltar mantém; só cria na revisão; clique duplo não cria dois", async () => {
    api.post.mockResolvedValue({ data: { pedido: "p-novo" } });
    mount("/revenda/novo");
    const name = await screen.findByLabelText(/Nome curto/);
    const go = () => fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.change(name, { target: { value: "escola-norte" } });
    go();
    expect(screen.getByRole("alert").textContent).toContain("Já existe um cliente");
    fireEvent.change(name, { target: { value: "Api" } });
    go();
    expect(screen.getByRole("alert").textContent).toContain("do próprio sistema");
    fireEvent.change(name, { target: { value: "Escola-Nova" } });
    expect(screen.getByText("Endereço: escola-nova.exemplo.test")).toBeTruthy();
    go();
    fireEvent.click(screen.getByRole("radio", { name: /Completo/ }));
    go();
    go();
    expect(screen.getByRole("alert").textContent).toContain("e-mail");
    fireEvent.change(screen.getByLabelText("E-mail do administrador"), { target: { value: "diretora@escola.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByRole("radio", { name: /Completo/ }).checked).toBe(true);
    go();
    expect(screen.getByLabelText("E-mail do administrador").value).toBe("diretora@escola.test");
    go();
    expect(api.post).not.toHaveBeenCalled();
    const create = screen.getByRole("button", { name: "Criar cliente" });
    fireEvent.click(create);
    fireEvent.click(create);
    await screen.findByText("Criando escola-nova");
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith("/revenda/clientes", { cliente: "escola-nova", plano: "completo", nome: "", email: "diretora@escola.test" });
  });

  it("o pedido é acompanhado até ficar no ar ou dizer por que falhou", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      api.post.mockResolvedValue({ data: { pedido: "p-novo" } });
      mount("/revenda/novo");
      fireEvent.change(await screen.findByLabelText(/Nome curto/), { target: { value: "escola-nova" } });
      fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
      fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
      fireEvent.change(screen.getByLabelText("E-mail do administrador"), { target: { value: "a@escola.test" } });
      fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
      fireEvent.click(screen.getByRole("button", { name: "Criar cliente" }));
      await screen.findByText("Criando escola-nova");
      await vi.advanceTimersByTimeAsync(4 * 60000);
      expect(screen.getByText(/Está demorando mais que o normal/)).toBeTruthy();
      answers["/revenda/clientes"] = { ativo: true, clientes: clients, pedidos: [{ id: "p-novo", acao: "criar", cliente: "escola-nova", resultado: { ok: false, mensagem: "a memória do servidor está em 85%" } }] };
      await vi.advanceTimersByTimeAsync(6000);
      expect((await screen.findByRole("alert")).textContent).toContain("memória do servidor");
    } finally {
      vi.useRealTimers();
    }
  });

  it("modelo: situação, pedido pendente e filtro sem acento", () => {
    expect(situationOf({ estado: "ativo", saude: "ok" }).text).toBe("No ar");
    expect(pendingOf([{ cliente: "a", resultado: { ok: true } }], "a")).toBeNull();
    expect(filterClients(clients, { plan: "basico" }).map((c) => c.cliente)).toEqual(["colegio-sul", "curso-leste"]);
  });
});
