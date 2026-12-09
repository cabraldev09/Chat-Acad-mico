import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "react-router-dom";
import { createMemoryHistory } from "history";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));
vi.mock("../components/MainContainer", () => ({ default: ({ children }) => <div>{children}</div> }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import Prospect, { nextStep } from "../pages/Prospect";
import { buildMenu, flatMenu } from "../layout/menuModel";

// Prospecção (instalação Ingressa Vendas). Dados fictícios.
const ADMIN = { id: 1, profile: "admin", role: "admin" };
const COORD = { id: 2, profile: "user", role: "coordenacao" };
const checks = (ok) => [
  { key: "funil", ok, text: ok ? "Funil Mantenedores, campos e agente criados" : "Preparar o ambiente: funil Mantenedores, campos e o agente", to: "" },
  { key: "chave", ok: true, text: "Chave de IA conectada", to: "/ai-agents" },
  { key: "numero", ok: false, text: "Conectar o número oficial (WhatsApp da Meta)", to: "/connections" },
];
const ready = { ativo: true, pipelineId: 9, agent: { id: 3, name: "Prospecção B2B – Ingressa", active: false }, checks: checks(true), resultados: { mantenedores: 2, comBaseLegal: 1, enviados: 0, responderam: 1, demonstracoes: 1 }, etapas: [{ id: 21, name: "Novo", type: "open", total: 1 }, { id: 22, name: "Demonstração marcada", type: "open", total: 1 }] };
const keepers = { total: 2, demonstracoes: [{ leadId: 2, nome: "Ana Exemplo", instituicao: "Rede Exemplo", quando: "2027-01-12T14:00:00Z" }], mantenedores: [
  { id: 1, nome: "Bruno Exemplo", etapa: "Novo", instituicao: "Instituto Teste", cargo: "Diretor", cidade: "Porto Velho", quantidade_polos: 3, ultimoContato: null, respondeu: false, demonstracao: null },
  { id: 2, nome: "Ana Exemplo", etapa: "Demonstração marcada", instituicao: "Rede Exemplo", cargo: "Mantenedora", cidade: null, quantidade_polos: null, ultimoContato: "2027-01-10T10:00:00Z", respondeu: true, demonstracao: "2027-01-12T14:00:00Z" },
] };
let answers;
const mount = (user = ADMIN) => render(<AuthContext.Provider value={{ user }}><Router history={createMemoryHistory()}><Prospect /></Router></AuthContext.Provider>);

beforeEach(() => {
  answers = { "/prospeccao": ready, "/prospeccao/mantenedores": keepers };
  api.get.mockImplementation((url) => (url in answers ? Promise.resolve({ data: answers[url] }) : Promise.reject(new Error("x"))));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Prospecção", () => {
  it("mostra o que falta com o link da tela certa, os resultados e os mantenedores com os campos", async () => {
    mount();
    expect(await screen.findByText("Para começar")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Conectar o número oficial (WhatsApp da Meta)" }).getAttribute("href")).toBe("/connections");
    expect(screen.getByText("Demonstrações marcadas")).toBeTruthy();
    expect(await screen.findByText("Instituto Teste")).toBeTruthy();
    expect(screen.getByText(/Próximas demonstrações/)).toBeTruthy();
    expect(screen.getAllByText("Respondeu").length).toBe(1);
  });

  it("criar a lista da campanha usa o funil Mantenedores e não envia nada", async () => {
    api.post.mockResolvedValue({ data: {} });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Criar a lista da campanha" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/contact-lists/from-leads", expect.objectContaining({ pipelineId: 9 })));
    expect(api.post.mock.calls.every(([u]) => !/campaigns/.test(u))).toBe(true);
  });

  it("sem o funil: a administração prepara; a coordenação só vê o aviso", async () => {
    answers["/prospeccao"] = { ...ready, pipelineId: null, checks: checks(false), etapas: [] };
    api.post.mockResolvedValue({ data: { ...ready, criados: ["funil Mantenedores"] } });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Preparar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/prospeccao/preparar"));
    cleanup();
    mount(COORD);
    expect(await screen.findByText(/a administração prepara/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Preparar" })).toBeNull();
  });

  it("erro ao carregar mostra tentar de novo", async () => {
    answers = {};
    mount();
    expect(await screen.findByRole("button", { name: /tentar/i })).toBeTruthy();
  });

  it("o item do menu só existe na instalação Ingressa Vendas e para a gestão", () => {
    const has = (user, company) => flatMenu(buildMenu({ user, company, whatsApps: [] })).some((i) => i.to === "/prospeccao");
    expect(has(ADMIN, { prospeccao: true })).toBe(true);
    expect(has(COORD, { prospeccao: true })).toBe(true);
    expect(has({ id: 4, profile: "user", role: "consultor" }, { prospeccao: true })).toBe(false);
    expect(has(ADMIN, { prospeccao: false })).toBe(false);
    expect(nextStep(checks(true)).key).toBe("numero");
  });
});
