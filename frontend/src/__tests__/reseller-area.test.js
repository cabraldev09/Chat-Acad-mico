import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router, Route } from "react-router-dom";
import { createMemoryHistory } from "history";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), copyDialog: vi.fn() }));
vi.mock("../components/MainContainer", () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock("../hooks/useUiV2", () => ({ default: vi.fn() }));
vi.mock("../context/Company/CompanyContext", () => ({ useCompany: () => ({ loaded: true, company: {} }) }));

import api from "../services/api";
import useUiV2 from "../hooks/useUiV2";
import { confirmDialog } from "../components/ConfirmDialog";
import { AuthContext } from "../context/Auth/AuthContext";
import Revenda from "../pages/Revenda";
import { buildMenu, flatMenu } from "../layout/menuModel";
import { dbText, filterClients, nearLimit, pendingOf, secretNameOf, situationOf, usageOf } from "../pages/Revenda/model";

// T16: a área própria da revenda (dados fictícios)
const ADMIN = { id: 1, profile: "admin", role: "admin" };
const clients = [
  { cliente: "escola-norte", dominio: "escola-norte.exemplo.test", plano: "completo", estado: "ativo", saude: "ok", banco: { tipo: "servidor", host: null }, criadoEm: "2027-01-10T12:00:00Z", metricas: { polos: 3, usuarios: 12, conexoes: 2, conexoesLigadas: 1, mensagensNoMes: 1500, iaTokensNoMes: 20000, versao: "abc1234", bancoMb: 85, uso: { barras: [{ key: "users", used: 12, limit: 12 }, { key: "polos", used: 3, limit: 10 }, { key: "qr", used: 1, limit: null }], ia: { used: 4200, limit: 5000 } } } },
  { cliente: "colegio-sul", dominio: "colegio-sul.exemplo.test", plano: "basico", estado: "suspenso", saude: "ok", banco: { tipo: "supabase", host: "aws-0-sa-east-1.pooler.supabase.com" }, metricas: null },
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

  it("banco: diz onde ficam os dados e guia a mudança para o Supabase sem pedir a conexão na tela", async () => {
    mount("/revenda/clientes/escola-norte");
    expect(await screen.findByText("abc1234")).toBeTruthy();
    expect(screen.getByText("Servidor compartilhado")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Banco" }));
    expect(screen.getByText("Mover para o Supabase")).toBeTruthy();
    expect(screen.getByText("CLIENTE_DB_ESCOLA_NORTE")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar o nome" })).toBeTruthy();
    expect(document.querySelector("input, textarea")).toBeNull();
    cleanup();
    mount("/revenda/clientes/colegio-sul");
    fireEvent.click(await screen.findByRole("tab", { name: "Banco" }));
    expect(screen.getAllByText("Supabase (aws-0-sa-east-1.pooler.supabase.com)").length).toBeGreaterThan(0);
    expect(screen.queryByText("Mover para o Supabase")).toBeNull();
    cleanup();
    mount("/revenda/clientes");
    expect(await screen.findByText("Banco próprio (Supabase)")).toBeTruthy();
    expect(dbText({})).toBe("Não informado");
    expect(secretNameOf("a-b-c")).toBe("CLIENTE_DB_A_B_C");
  });

  it("trocar o plano: escolhe o novo, confirma e vira pedido; o plano atual não aparece na lista", async () => {
    mount("/revenda/clientes/escola-norte");
    fireEvent.click(await screen.findByRole("tab", { name: "Ações" }));
    const select = screen.getByLabelText("Novo plano");
    expect(within(select).queryByRole("option", { name: "Completo" })).toBeNull();
    const btn = screen.getByRole("button", { name: "Trocar o plano" });
    expect(btn.disabled).toBe(true);
    fireEvent.change(select, { target: { value: "polo" } });
    fireEvent.click(btn);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/revenda/clientes/escola-norte/plano", { plano: "polo" }));
    expect(confirmDialog.mock.calls[0][0].title).toBe("Passar escola-norte para o plano Polo?");
  });

  it("uso do plano: barras com o limite, aviso perto e no limite, banco em MB; a lista mostra quem está perto", async () => {
    mount("/revenda/clientes/escola-norte");
    expect(await screen.findByText("Uso do plano")).toBeTruthy();
    expect(screen.getByText("85 MB")).toBeTruthy();
    expect(screen.getByText(/Chegou ao limite do plano/)).toBeTruthy();
    expect(screen.getByText("Perto do limite (84%).")).toBeTruthy();
    expect(screen.getByText("1 (sem limite)")).toBeTruthy();
    cleanup();
    mount("/revenda/clientes");
    expect(await screen.findByText(/Perto do limite: usuários, respostas de ia no mês/)).toBeTruthy();
    expect(usageOf(null)).toEqual([]);
    expect(nearLimit({ uso: { barras: [{ key: "official", used: 1, limit: 0 }], ia: { used: 0, limit: null } } }).map((u) => u.key)).toEqual(["official"]);
  });

  it("as seções ainda não redesenhadas continuam com o que existe hoje", async () => {
    mount("/revenda/novo");
    expect((await screen.findAllByText(/Nome curto/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Criar cliente" })).toBeTruthy();
  });

  it("modelo: situação, pedido pendente e filtro sem acento", () => {
    expect(situationOf({ estado: "ativo", saude: "ok" }).text).toBe("No ar");
    expect(pendingOf([{ cliente: "a", resultado: { ok: true } }], "a")).toBeNull();
    expect(filterClients(clients, { plan: "basico" }).map((c) => c.cliente)).toEqual(["colegio-sul", "curso-leste"]);
  });
});
