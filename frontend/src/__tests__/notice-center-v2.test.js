import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "react-router-dom";
import { createMemoryHistory } from "history";

// Lista de avisos do sino novo (ESP-025, T15), atrás da chave ui_v2_menu. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import { CompanyContext } from "../context/Company/CompanyContext";
import { NoticeList, useNotices } from "../components/NotificationCenter";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const now = () => new Date().toISOString();
const yesterday = () => new Date(Date.now() - 86400000).toISOString();
const SAMPLE = [
  { id: 1, kind: "proposal_viewed", level: "info", title: "Proposta aberta", body: "Bom momento para falar com o lead.", link: "/crm?lead=3", createdAt: now(), readAt: null },
  { id: 2, kind: "task_assigned", level: "warning", title: "Nova tarefa: Ligar", createdAt: now(), readAt: now() },
  { id: 3, kind: "whatsapp", level: "urgent", title: "Número desconectado", createdAt: yesterday(), readAt: null },
];
const Center = ({ onNavigate }) => { const notices = useNotices(); return <NoticeList notices={notices} onNavigate={onNavigate} />; };
const mount = ({ uiV2, history = createMemoryHistory() } = {}) => render(
  <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}>
    <Router history={history}><Center /></Router>
  </CompanyContext.Provider>
);
const serve = (notifications, unread) => api.get.mockResolvedValue({ data: { unread: unread === undefined ? notifications.filter((n) => !n.readAt).length : unread, notifications } });

describe("sino novo: abas, marcar todas e estados", () => {
  it("chave desligada: a lista de sempre (sem abas, 'Marcar todos como lidos')", async () => {
    for (const uiV2 of [undefined, {}, { menu: false }]) {
      serve(SAMPLE);
      mount({ uiV2 });
      await waitFor(() => expect(screen.getByText("Proposta aberta")).toBeTruthy());
      expect(screen.queryByRole("tablist")).toBeNull();
      expect(screen.getByText("Marcar todos como lidos")).toBeTruthy();
      cleanup();
    }
  });

  it("duas abas com contagem; Não lidas mostra só os não lidos; as setas trocam de aba", async () => {
    serve(SAMPLE);
    mount({ uiV2: { menu: true } });
    await waitFor(() => expect(screen.getByRole("tablist", { name: "Avisos" })).toBeTruthy());
    const all = screen.getByRole("tab", { name: /^Todas/ });
    const unread = screen.getByRole("tab", { name: /^Não lidas/ });
    expect(all.textContent).toMatch(/3/);
    expect(unread.textContent).toMatch(/2/);
    expect(all.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Nova tarefa: Ligar")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(unread.getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByText("Nova tarefa: Ligar")).toBeNull();
    expect(screen.getByText("Proposta aberta")).toBeTruthy();
    expect(screen.getByText("Número desconectado")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "Home" });
    expect(all.getAttribute("aria-selected")).toBe("true");
    // only the selected tab is in the tab order
    expect(all.getAttribute("tabindex")).toBe("0");
    expect(unread.getAttribute("tabindex")).toBe("-1");
  });

  it("não lida é dita por texto e por ponto, nunca só pela cor", async () => {
    serve(SAMPLE);
    mount({ uiV2: { menu: true } });
    await waitFor(() => expect(screen.getByText("Proposta aberta")).toBeTruthy());
    const rows = [...document.querySelectorAll("[data-unread]")];
    expect(rows.map((r) => r.getAttribute("data-unread"))).toEqual(["true", "false", "true"]);
    expect(rows[0].textContent).toMatch(/Não lida:/);
    expect(rows[1].textContent).not.toMatch(/Não lida:/);
  });

  it("marcar todas como lidas chama o servidor, zera as contagens e desliga o botão", async () => {
    serve(SAMPLE);
    api.put.mockResolvedValue({ data: { updated: 2 } });
    mount({ uiV2: { menu: true } });
    await waitFor(() => expect(screen.getByText("Proposta aberta")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Marcar todas como lidas/ }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/notifications/read-all"));
    expect(screen.getByRole("button", { name: /Marcar todas como lidas/ }).disabled).toBe(true);
    expect([...document.querySelectorAll("[data-unread='true']")].length).toBe(0);
    // the tab of the unread ones says it is all in order, with a way back
    fireEvent.click(screen.getByRole("tab", { name: /^Não lidas/ }));
    expect(screen.getByText("Nenhum aviso não lido. Tudo em dia.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver todas" }));
    expect(screen.getByRole("tab", { name: /^Todas/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("abrir um aviso marca como lido, vai ao destino e avisa o painel para fechar", async () => {
    serve(SAMPLE);
    api.put.mockResolvedValue({ data: {} });
    const history = createMemoryHistory();
    const onNavigate = vi.fn();
    render(
      <CompanyContext.Provider value={{ company: { uiV2: { menu: true } }, loaded: true, reload: () => Promise.resolve() }}>
        <Router history={history}><Center onNavigate={onNavigate} /></Router>
      </CompanyContext.Provider>
    );
    await waitFor(() => expect(screen.getByText("Proposta aberta")).toBeTruthy());
    fireEvent.click(screen.getByText("Proposta aberta"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/notifications/1/read"));
    expect(history.location.pathname + history.location.search).toBe("/crm?lead=3");
    expect(onNavigate).toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: /^Não lidas/ }).textContent).toMatch(/1/);
  });

  it("carregando mostra o esqueleto; erro oferece tentar de novo; sem avisos diz o que vai aparecer", async () => {
    let release;
    api.get.mockImplementation(() => new Promise((r) => { release = () => r({ data: { unread: 0, notifications: [] } }); }));
    mount({ uiV2: { menu: true } });
    expect(screen.getByTestId("notices-loading")).toBeTruthy();
    await act(async () => { release(); });
    await waitFor(() => expect(screen.getByText(/Nenhum aviso por enquanto/)).toBeTruthy());
    cleanup();
    api.get.mockReset();
    api.get.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce({ data: { unread: 0, notifications: [] } });
    mount({ uiV2: { menu: true } });
    await waitFor(() => expect(screen.getByText("Não foi possível carregar os avisos.")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByText(/Nenhum aviso por enquanto/)).toBeTruthy());
  });

  it("agrupa por dia: Hoje e Ontem", async () => {
    serve(SAMPLE);
    mount({ uiV2: { menu: true } });
    await waitFor(() => expect(screen.getByText("Proposta aberta")).toBeTruthy());
    expect(within(screen.getByRole("region", { name: "Hoje" })).getByText("Proposta aberta")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Ontem" })).getByText("Número desconectado")).toBeTruthy();
  });
});
