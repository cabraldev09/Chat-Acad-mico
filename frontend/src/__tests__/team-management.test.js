import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Gestão da equipe e dos polos (Configurações → Usuários e Polos e equipes): carregando, vazio, erro e com dados. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), disconnect: vi.fn(), emit: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));
vi.mock("../components/UserModal", () => ({ default: () => null }));
vi.mock("../components/InviteStaffDialog", () => ({ default: () => null }));
vi.mock("../components/ImportWizard", () => ({ default: () => null }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: () => Promise.resolve({ data: { users: [] } }) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { TeamTable, lastSeenText, monthOptions } from "../components/TeamManagement";
import { PoloDetail, PoloNumbers } from "../pages/Polos/PoloInsights";
import Users from "../pages/Users";
import Polos from "../pages/Polos";

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8, table: 8 }, border: { divider: "1px solid #ddd" }, palette: { cards: { background: "#fff" } } });
const wrap = (ui, user = { id: 1, profile: "admin", role: "admin" }) => render(
  <ThemeProvider theme={theme}><AuthContext.Provider value={{ user }}><MemoryRouter>{ui}</MemoryRouter></AuthContext.Provider></ThemeProvider>
);

const ana = { id: 5, name: "Ana Exemplo", email: "ana@exemplo.com", role: "consultor", profile: "user", acceptsNewTickets: true, lastSeenAt: null, polos: [{ id: 3, name: "Polo Centro" }], stats: { enrollments: 4, feePaid: 1234.5, feeCount: 3, portfolio: 17 } };
const bia = { id: 6, name: "Bia Exemplo", email: "bia@exemplo.com", role: "consultor", profile: "user", acceptsNewTickets: false, lastSeenAt: null, polos: [], stats: { enrollments: 0, feePaid: 0, feeCount: 0, portfolio: 2 } };
const noop = () => undefined;
const tableProps = { canChange: () => true, canDelete: true, onEdit: noop, onDelete: noop, onTransfer: noop, onTogglePause: noop, onStats: noop };

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("tabela da equipe", () => {
  it("carregando: mostra a forma das linhas, sem dizer que está vazio", () => {
    wrap(<TeamTable {...tableProps} loading users={[]} />);
    expect(screen.queryByText("Nenhuma pessoa na equipe")).toBeNull();
    expect(document.querySelectorAll(".MuiSkeleton-root").length).toBeGreaterThan(0);
  });
  it("vazio: diz o que fazer; com filtro, diz para trocar o filtro", () => {
    wrap(<TeamTable {...tableProps} users={[]} />);
    expect(screen.getByText("Nenhuma pessoa na equipe")).toBeTruthy();
    cleanup();
    wrap(<TeamTable {...tableProps} users={[]} filtered />);
    expect(screen.getByText("Ninguém com esses filtros")).toBeTruthy();
  });
  it("erro: avisa e oferece tentar de novo", () => {
    const retry = vi.fn();
    wrap(<TeamTable {...tableProps} error users={[]} onRetry={retry} />);
    fireEvent.click(screen.getByText("Tentar de novo"));
    expect(retry).toHaveBeenCalled();
  });
  it("com dados: polo, perfil, situação, matrículas, taxa paga e carteira de cada pessoa", () => {
    wrap(<TeamTable {...tableProps} users={[ana, bia]} />);
    const row = screen.getByTestId("team-row-5");
    expect(row.textContent).toContain("Polo Centro");
    expect(row.textContent).toContain("Consultor");
    expect(row.textContent).toContain("Recebendo leads");
    expect(row.textContent).toMatch(/R\$\s?1\.234,50/);
    expect(row.textContent).toContain("17");
    const other = screen.getByTestId("team-row-6");
    expect(other.textContent).toContain("Sem polo");
    expect(other.textContent).toContain("Pausado");
    expect(other.textContent).toContain("Nunca entrou");
  });
  it("o menu de cada pessoa tem transferir carteira e pausar", () => {
    const onTransfer = vi.fn();
    const onTogglePause = vi.fn();
    wrap(<TeamTable {...tableProps} users={[ana]} onTransfer={onTransfer} onTogglePause={onTogglePause} />);
    fireEvent.click(screen.getByLabelText("Mais ações de Ana Exemplo"));
    fireEvent.click(screen.getByText("Transferir carteira"));
    expect(onTransfer).toHaveBeenCalledWith(ana);
    fireEvent.click(screen.getByLabelText("Mais ações de Ana Exemplo"));
    fireEvent.click(screen.getByText("Pausar recebimento de leads"));
    expect(onTogglePause).toHaveBeenCalledWith(ana);
  });
  it("sem permissão para mudar a pessoa (administrador, para a coordenação), nenhuma ação", () => {
    wrap(<TeamTable {...tableProps} users={[ana]} canChange={() => false} />);
    expect(screen.queryByLabelText("Mais ações de Ana Exemplo")).toBeNull();
  });
  it("datas e meses", () => {
    expect(lastSeenText(null)).toBe("Nunca entrou");
    expect(lastSeenText(new Date(Date.now() - 5 * 86400000).toISOString())).toBe("Há 5 dias");
    const m = monthOptions(new Date("2026-01-15T12:00:00Z"), 3);
    expect(m.map((x) => x.value)).toEqual(["2026-01", "2025-12", "2025-11"]);
    expect(m[0].label).toBe("janeiro de 2026");
  });
});

describe("página Usuários", () => {
  beforeEach(() => {
    api.get.mockImplementation((url) => {
      if (url === "/team") return Promise.resolve({ data: { month: "2026-12", polos: [{ id: 3, name: "Polo Centro" }], users: [ana, bia] } });
      if (url === "/invites") return Promise.reject(new Error("403"));
      return Promise.resolve({ data: {} });
    });
  });
  it("lê a equipe de GET /team, mostra os totais do mês e filtra pelo polo no servidor", async () => {
    wrap(<Users />);
    await waitFor(() => expect(screen.getByTestId("team-row-5")).toBeTruthy());
    expect(screen.getByLabelText("Totais da equipe no mês").textContent).toContain("19");
    const first = api.get.mock.calls.find((c) => c[0] === "/team");
    expect(first[1].params).toMatchObject({ poloId: "", role: "", search: "" });
  });
  it("pausar pede confirmação e salva na pessoa", async () => {
    api.put.mockResolvedValue({ data: {} });
    wrap(<Users />);
    await waitFor(() => expect(screen.getByTestId("team-row-5")).toBeTruthy());
    fireEvent.click(screen.getByLabelText("Mais ações de Ana Exemplo"));
    fireEvent.click(screen.getByText("Pausar recebimento de leads"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/users/5", { acceptsNewTickets: false }));
    await waitFor(() => expect(screen.getByTestId("team-row-5").textContent).toContain("Pausado"));
  });
});

describe("números e detalhe do polo", () => {
  const stats = { id: 3, enrollments: 7, feePaid: 500, consultants: 4, unowned: 2, goal: { target: 10, done: 7, pct: 70 } };
  it("cartão: carregando, com meta e sem meta", () => {
    wrap(<PoloNumbers loading />);
    expect(document.querySelector(".ui-skeleton")).toBeTruthy();
    cleanup();
    wrap(<PoloNumbers stats={stats} />);
    const box = screen.getByTestId("polo-numbers-3");
    expect(box.textContent).toContain("7 de 10");
    expect(box.textContent).toMatch(/R\$\s?500,00/);
    expect(box.textContent).toContain("Leads sem dono");
    cleanup();
    wrap(<PoloNumbers stats={{ ...stats, goal: null }} />);
    expect(screen.getByText("Sem meta para este mês")).toBeTruthy();
  });
  it("detalhe: carregando e depois o ranking e o funil", async () => {
    let resolve;
    api.get.mockImplementation(() => new Promise((r) => { resolve = r; }));
    wrap(<PoloDetail open polo={{ id: 3, name: "Polo Centro" }} month="2026-12" onClose={noop} />);
    expect(screen.getByTestId("polo-detail-loading")).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith("/team/polos/3", { params: { month: "2026-12" } });
    resolve({ data: { ranking: [{ userId: 5, name: "Ana Exemplo", enrollments: 4, feePaid: 300, portfolio: 9 }], funnel: [{ stageId: 1, name: "Novo", count: 12, pipeline: null }] } });
    await waitFor(() => expect(screen.getByText("Ana Exemplo")).toBeTruthy());
    expect(screen.getByText("4 matrículas")).toBeTruthy();
    expect(screen.getByText("Novo")).toBeTruthy();
  });
  it("detalhe vazio e com erro", async () => {
    api.get.mockResolvedValue({ data: { ranking: [], funnel: [] } });
    wrap(<PoloDetail open polo={{ id: 3, name: "Polo Centro" }} month="2026-12" onClose={noop} />);
    await waitFor(() => expect(screen.getByText("Nenhum consultor neste polo")).toBeTruthy());
    expect(screen.getByText("Nenhum lead em aberto")).toBeTruthy();
    cleanup();
    api.get.mockRejectedValue(new Error("500"));
    wrap(<PoloDetail open polo={{ id: 3, name: "Polo Centro" }} month="2026-12" onClose={noop} />);
    await waitFor(() => expect(screen.getByText("Não foi possível carregar o polo.")).toBeTruthy());
  });
});

describe("página Polos e equipes", () => {
  const polos = [
    { id: 3, name: "Polo Centro", active: true, members: [{ id: 1, userId: 2, role: "coordenacao", user: { name: "Coord" } }] },
    { id: 9, name: "Polo Norte", active: true, members: [] },
  ];
  beforeEach(() => {
    api.get.mockImplementation((url) => {
      if (url === "/polos") return Promise.resolve({ data: polos });
      if (url === "/team/polos") return Promise.resolve({ data: { month: "2026-12", polos: [{ id: 3, enrollments: 7, feePaid: 500, consultants: 4, unowned: 2, goal: null }] } });
      return Promise.resolve({ data: {} });
    });
  });
  it("a coordenação vê só os seus polos, com os números do mês", async () => {
    wrap(<Polos />, { id: 2, profile: "user", role: "coordenacao" });
    await waitFor(() => expect(screen.getByTestId("polo-numbers-3")).toBeTruthy());
    expect(screen.queryByText("Polo Norte")).toBeNull();
  });
  it("a administração vê todos; o erro dos números não esconde os polos", async () => {
    api.get.mockImplementation((url) => (url === "/polos" ? Promise.resolve({ data: polos }) : url === "/team/polos" ? Promise.reject(new Error("500")) : Promise.resolve({ data: {} })));
    wrap(<Polos />);
    await waitFor(() => expect(screen.getByText("Não foi possível carregar os números do mês.")).toBeTruthy());
    expect(screen.getByText("Polo Norte")).toBeTruthy();
    expect(screen.getByText("Polo Centro")).toBeTruthy();
  });
});
