import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Configurações > Telas novas: ligar para a equipe (com confirmação) ou ver só para mim. Dados fictícios.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
const confirm = vi.hoisted(() => vi.fn());
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: confirm, promptDialog: vi.fn(() => Promise.resolve(null)) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import NewScreens from "../pages/SettingsHub/NewScreens";
import { infoOf, screensOf, settingKeyOf } from "../pages/SettingsHub/uiScreens";
import SettingsHub from "../pages/SettingsHub";
import useUiV2, { PREVIEW_KEY, previewWith, resolveUiV2 } from "../hooks/useUiV2";

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 }, border: { divider: "1px solid #ccc" }, palette: { cards: { background: "#fff" } } });
const FLAGS = { all: false, menu: false, boasvindas: false, caixa: false };
const reload = vi.fn();
import { toast } from "react-toastify";
beforeEach(() => { confirm.mockResolvedValue(true); window.localStorage.clear(); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const wrap = (ui, { uiV2 = FLAGS, user = { id: 1, profile: "admin", role: "admin" }, loaded = true, path = "/configuracoes?secao=telas" } = {}) => render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user }}>
      <CompanyContext.Provider value={{ company: { uiV2 }, loaded, reload }}><MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter></CompanyContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
);
const row = (key) => document.querySelector(`[data-screen="${key}"]`);
const team = (name) => screen.getByRole("checkbox", { name: `${name}: para a equipe` });

describe("lista e chaves", () => {
  it("a lista vem das chaves do servidor; uma chave nova aparece sozinha; cada uma tem a sua configuração", () => {
    expect(screensOf({ caixa: false, all: true, menu: false, conexoes: false, outra_nova: false })).toEqual(["all", "menu", "caixa", "conexoes", "outra_nova"]);
    expect(screensOf(null)).toEqual([]);
    expect(settingKeyOf("all")).toBe("ui_v2");
    expect(settingKeyOf("menu")).toBe("ui_v2_menu");
  });

  it("agentes tem nome e frase próprios e a caixa descreve os filtros que já chegaram", () => {
    expect(infoOf("agentes").name).toBe("Agentes de IA");
    expect(infoOf("agentes").text).toMatch(/Duplicar/);
    expect(infoOf("caixa").text).not.toMatch(/próxima atualização/);
    expect(infoOf("caixa").text).toMatch(/janela de 24 h/);
  });
  it("ver só para mim ACRESCENTA ao que a empresa ligou; tirar não desliga o que é da equipe", () => {
    const screens = ["all", "menu", "caixa"];
    expect(previewWith("", "menu", true, screens)).toBe("menu");
    expect(previewWith("menu", "caixa", true, screens)).toBe("menu,caixa");
    expect(previewWith("menu,caixa", "menu", false, screens)).toBe("caixa");
    expect(previewWith("all", "menu", false, screens)).toBe("caixa");
    expect(previewWith("menu", "all", true, screens)).toBe("all");
    expect(previewWith("all", "all", false, screens)).toBe("");
    // com "menu" na pré-visualização, a caixa ligada para a equipe continua aparecendo para o administrador
    expect(resolveUiV2({ flags: { caixa: true }, screen: "caixa", admin: true, preview: "menu" })).toBe(true);
    expect(resolveUiV2({ flags: {}, screen: "menu", admin: true, preview: "menu" })).toBe(true);
    // quem não é administrador não tem pré-visualização
    expect(resolveUiV2({ flags: {}, screen: "menu", admin: false, preview: "menu" })).toBe(false);
  });
});

describe("página Telas novas", () => {
  const save = vi.fn(() => Promise.resolve());

  it("uma linha por tela, com a frase e o aviso de até 1 minuto", () => {
    wrap(<NewScreens values={{}} save={save} />);
    for (const key of ["all", "menu", "boasvindas", "caixa"]) expect(row(key), key).toBeTruthy();
    expect(screen.getByText(/A mudança chega ao recarregar, em até 1 minuto\./)).toBeTruthy();
    expect(within(row("menu")).getByText("Menu lateral")).toBeTruthy();
    expect(team("Menu lateral").checked).toBe(false);
  });

  it("automações já é o padrão: ligada sem a configuração, desligada só com false", () => {
    wrap(<NewScreens values={{}} save={save} />, { uiV2: { ...FLAGS, automacoes: true } });
    expect(team("Automações").checked).toBe(true);
    cleanup();
    wrap(<NewScreens values={{ ui_v2_automacoes: "false" }} save={save} />, { uiV2: { ...FLAGS, automacoes: false } });
    expect(team("Automações").checked).toBe(false);
  });

  it("ligar para a equipe pede confirmação; recusar não grava; confirmar grava 'true' e relê a empresa", async () => {
    wrap(<NewScreens values={{}} save={save} />);
    confirm.mockResolvedValueOnce(false);
    fireEvent.click(team("Menu lateral"));
    await act(async () => { await Promise.resolve(); });
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Ligar para a equipe: Menu lateral?", message: expect.stringContaining("em até 1 minuto") }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(team("Menu lateral"));
    await waitFor(() => expect(save).toHaveBeenCalledWith("ui_v2_menu", "true"));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("desligar grava 'false' sem perguntar; 'Todas' usa a chave geral e avisa nas outras linhas", async () => {
    wrap(<NewScreens values={{ ui_v2_menu: "true", ui_v2: "true" }} save={save} />);
    expect(team("Menu lateral").checked).toBe(true);
    expect(within(row("caixa")).getByText(/Ligada para a equipe por “Todas as telas novas”/)).toBeTruthy();
    fireEvent.click(team("Menu lateral"));
    await waitFor(() => expect(save).toHaveBeenCalledWith("ui_v2_menu", "false"));
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(team("Todas as telas novas"));
    await waitFor(() => expect(save).toHaveBeenCalledWith("ui_v2", "false"));
  });

  it("o aviso 'a tela de sempre volta' só aparece quando gravou e a tela ficou mesmo desligada", async () => {
    // gravação recusada: nenhum aviso e a empresa não é relida
    const failed = vi.fn(() => Promise.resolve(false));
    wrap(<NewScreens values={{ ui_v2_menu: "true" }} save={failed} />);
    fireEvent.click(team("Menu lateral"));
    await waitFor(() => expect(failed).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(toast.info).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    cleanup();
    // "Todas" mantém a tela ligada: sem aviso
    const ok = vi.fn(() => Promise.resolve(true));
    wrap(<NewScreens values={{ ui_v2_menu: "true", ui_v2: "true" }} save={ok} />);
    fireEvent.click(team("Menu lateral"));
    await waitFor(() => expect(ok).toHaveBeenCalledWith("ui_v2_menu", "false"));
    await act(async () => { await Promise.resolve(); });
    expect(toast.info).not.toHaveBeenCalled();
    cleanup();
    // desligar "Todas" com uma tela ligada sozinha: ela continua, sem aviso
    wrap(<NewScreens values={{ ui_v2: "true", ui_v2_caixa: "true" }} save={ok} />);
    fireEvent.click(team("Todas as telas novas"));
    await waitFor(() => expect(ok).toHaveBeenCalledWith("ui_v2", "false"));
    await act(async () => { await Promise.resolve(); });
    expect(toast.info).not.toHaveBeenCalled();
    cleanup();
    // desligou de verdade: avisa
    wrap(<NewScreens values={{ ui_v2_menu: "true" }} save={ok} />);
    fireEvent.click(team("Menu lateral"));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Menu lateral: a tela de sempre volta ao recarregar, em até 1 minuto."));
  });

  it("ver só para mim muda só este navegador, na hora, sem gravar configuração", async () => {
    const Probe = () => <span data-testid="on">{String(useUiV2("menu"))}</span>;
    wrap(<><NewScreens values={{}} save={save} /><Probe /></>);
    expect(screen.getByTestId("on").textContent).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Menu lateral: ver só para mim" }));
    expect(window.localStorage.getItem(PREVIEW_KEY)).toBe("menu");
    expect(screen.getByTestId("on").textContent).toBe("true");
    expect(save).not.toHaveBeenCalled();
    expect(api.put).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Voltar a ver o que a equipe vê" }));
    expect(window.localStorage.getItem(PREVIEW_KEY)).toBeNull();
    expect(screen.getByTestId("on").textContent).toBe("false");
  });

  it("carregando mostra o esqueleto; servidor sem telas diz isso", () => {
    wrap(<NewScreens values={null} save={save} />);
    expect(screen.getByTestId("screens-loading")).toBeTruthy();
    cleanup();
    wrap(<NewScreens values={{}} save={save} />, { uiV2: null });
    expect(screen.getByText("Nenhuma tela nova para ligar.")).toBeTruthy();
  });
});

describe("quem vê a página", () => {
  beforeEach(() => {
    api.get.mockImplementation((url) => {
      if (url === "/settings") return Promise.resolve({ data: [{ key: "ui_v2_menu", value: "true" }] });
      if (url === "/system/readiness") return Promise.resolve({ data: { items: [] } });
      if (url === "/crm/settings") return Promise.resolve({ data: {} });
      return Promise.resolve({ data: { users: [], items: [] } });
    });
  });
  it("o administrador do sistema abre Configurações > Telas novas, com o valor gravado", async () => {
    wrap(<SettingsHub />);
    await waitFor(() => expect(row("menu")).toBeTruthy(), { timeout: 4000 });
    expect(team("Menu lateral").checked).toBe(true);
  });
  it("a coordenação não vê o item nem a página, mesmo pelo endereço", async () => {
    wrap(<SettingsHub />, { user: { id: 2, profile: "user", role: "coordenacao", coordArea: "comercial" } });
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/settings"));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText("Telas novas")).toBeNull();
    expect(row("menu")).toBeNull();
  });
});
