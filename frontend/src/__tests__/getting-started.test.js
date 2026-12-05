import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";
import createAppTheme from "../theme";

// Comece aqui: a trilha dos gestores, com cada passo marcado pelos dados e o botão para o lugar de fazer. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import GettingStarted, { STEPS } from "../pages/GettingStarted";

const theme = createAppTheme("light");
const admin = { id: 1, profile: "admin", role: "admin", queues: [] };
const coord = { id: 2, profile: "coordenacao", role: "coordenacao", queues: [] };
const step = (key, phase, ok, count = 0, level = "required") => ({ key, phase, ok, count, level });
const sample = () => ({
  steps: [
    step("empresa", 1, false), step("polos", 1, true, 3), step("cursos", 1, true, 1), step("propostas", 1, false),
    step("equipe", 2, false), step("funil", 2, true, 2),
    step("canal", 3, false), step("agente", 3, false), step("fluxo", 3, false, 0, "recommended"),
    step("lead", 4, false), step("campanha", 4, false, 0, "recommended"), step("matricula", 4, false),
  ],
  done: 3, total: 12, missing: 7,
});
let data;
let prefs;
beforeEach(() => {
  data = sample();
  prefs = {};
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/me/preferences" ? prefs : data }));
  api.put.mockImplementation(() => Promise.resolve({ data: {} }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const page = (user = admin) => render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user }}>
      <MemoryRouter><GettingStarted /></MemoryRouter>
    </AuthContext.Provider>
  </ThemeProvider>
);

describe("Comece aqui", () => {
  it("mostra as quatro fases, o progresso e o próximo passo na primeira fase pendente", async () => {
    page();
    expect(await screen.findByText(/3 de 12 passos feitos/)).toBeTruthy();
    expect(screen.getByText(/Faltam 7 obrigatórios/)).toBeTruthy();
    for (const t of ["Preparar a instituição", "Montar a equipe", "Ligar os canais", "Primeiros resultados"]) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("25");
    expect(screen.getByLabelText("Preparar a instituição").textContent).toMatch(/Próximo passo/);
    expect(screen.getByLabelText("Montar a equipe").textContent).not.toMatch(/Próximo passo/);
  });
  it("passo pendente leva ao lugar certo; passo feito mostra a contagem; recomendado tem a marca", async () => {
    page();
    await screen.findByText(/3 de 12/);
    const link = (key) => document.querySelector(`[data-step="${key}"] a`);
    expect(link("propostas").getAttribute("href")).toBe("/configuracoes?secao=propostas");
    expect(link("equipe").getAttribute("href")).toBe("/configuracoes?secao=usuarios");
    expect(link("canal").getAttribute("href")).toBe("/connections");
    expect(link("polos")).toBeNull();
    expect(document.querySelector('[data-step="polos"]').textContent).toMatch(/3 polos/);
    expect(document.querySelector('[data-step="cursos"]').textContent).toMatch(/1 curso\b/);
    expect(document.querySelector('[data-step="fluxo"]').textContent).toMatch(/Recomendado/);
    // every step of the server has its text and its place (a new key without them would not show)
    for (const s of data.steps) expect(STEPS[s.key] && STEPS[s.key].to).toBeTruthy();
  });
  it("a coordenação não ganha botão para Empresa (só a administração abre)", async () => {
    page(coord);
    await screen.findByText(/3 de 12/);
    expect(document.querySelector('[data-step="empresa"] a')).toBeNull();
    expect(document.querySelector('[data-step="empresa"]').textContent).toMatch(/Quem resolve é a administração/);
    expect(document.querySelector('[data-step="propostas"] a')).toBeTruthy();
  });
  it("Esconder do menu salva a preferência e avisa o menu; Mostrar no menu desfaz", async () => {
    const heard = vi.fn();
    window.addEventListener("getting-started:changed", heard);
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Esconder do menu" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/me/preferences", { gettingStartedHidden: true }));
    await waitFor(() => expect(heard).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("button", { name: "Mostrar no menu" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/me/preferences", { gettingStartedHidden: false }));
    window.removeEventListener("getting-started:changed", heard);
  });
  it("tudo feito: aviso de pronto, sem botão de esconder", async () => {
    data = { ...data, steps: data.steps.map((s) => ({ ...s, ok: true, count: 1 })), done: 12, missing: 0 };
    page();
    expect(await screen.findByText(/Todos os passos feitos/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Esconder do menu" })).toBeNull();
  });
  it("erro ao carregar: mensagem e Tentar de novo, que carrega outra vez", async () => {
    api.get.mockImplementation(() => Promise.reject(new Error("fora")));
    page();
    expect(await screen.findByText("Não foi possível carregar os primeiros passos.")).toBeTruthy();
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/me/preferences" ? prefs : data }));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/3 de 12 passos feitos/)).toBeTruthy();
  });
});
