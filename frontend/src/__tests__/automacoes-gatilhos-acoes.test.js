import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: () => Promise.resolve({ data: { users: [{ id: 3, name: "Pessoa Fictícia" }] } }) }));

import api from "../services/api";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Triggers from "../pages/Chatbot/Triggers";
import Inspector from "../pages/Chatbot/Inspector";

// A2 e A4 atrás da chave ui_v2_automacoes (dados fictícios)
const EVENTS = [
  { key: "lead.created", label: "Novo lead no CRM", group: "CRM", available: true },
  { key: "ticket.queue_changed", label: "Conversa mudou de fila", group: "Conversas", available: true, v2: true, filters: [{ key: "queueId", label: "Para a fila", kind: "queue" }] },
  { key: "connection.down", label: "Conexão caiu", group: "Conexões", available: true, v2: true, noFlow: true, flowOptional: true, note: "Avisa no sino o dono da conexão.", filters: [{ key: "whatsappId", label: "Conexão", kind: "connection" }] },
];
const wrap = (uiV2, child) => (
  <ThemeProvider theme={createAppTheme("light")}>
    <AuthContext.Provider value={{ user: { id: 1, profile: "admin", role: "admin" } }}>
      <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}>{child}</CompanyContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
);
beforeEach(() => {
  api.get.mockReset();
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/automation-events" ? EVENTS : url === "/whatsapp" ? [{ id: 7, name: "Número Fictício", channel: "whatsapp" }] : url === "/queue" ? [{ id: 4, name: "Fila Fictícia" }] : [] }));
});
afterEach(() => cleanup());
const openEvents = async () => {
  fireEvent.click(await screen.findByText("Novo gatilho"));
  // a trigger without an automation (only tells the team) is made in the dialog of always
  fireEvent.click(await screen.findByText("Sem automação: só avisar a equipe ou responder comentários"));
  await waitFor(() => expect(screen.getAllByText("Quando isso acontecer").length).toBeGreaterThan(0));
  const dialog = screen.getAllByText("Quando isso acontecer")[0].closest('[role="dialog"]');
  fireEvent.mouseDown(dialog.querySelectorAll('[aria-haspopup="listbox"]')[0]);
  return screen.getByRole("listbox");
};

describe("A2: gatilhos novos só com a chave", () => {
  it("sem a chave: a lista de sempre", async () => {
    render(wrap({ automacoes: false }, <Triggers flows={[]} />));
    const list = await openEvents();
    expect(within(list).getByText("Novo lead no CRM")).toBeTruthy();
    expect(within(list).queryByText("Conversa mudou de fila")).toBeNull();
    expect(within(list).queryByText("Conexão caiu")).toBeNull();
  });

  it("com a chave: os novos aparecem; conexão caiu lista todas as conexões e não pede fluxo", async () => {
    render(wrap({ automacoes: true }, <Triggers flows={[{ id: 1, name: "Fluxo", status: "published" }]} />));
    const list = await openEvents();
    fireEvent.click(within(list).getByText("Conexão caiu"));
    await waitFor(() => expect(screen.getByText("Este gatilho só avisa a equipe no sino: nenhum fluxo roda.")).toBeTruthy());
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText(/Executar o fluxo/)).toBeNull();
    const selects = dialog.querySelectorAll('[aria-haspopup="listbox"]');
    expect(selects.length).toBe(2); // o evento e a conexão: nenhum seletor de fluxo
    fireEvent.mouseDown(selects[1]);
    expect(within(screen.getByRole("listbox")).getByText("Número Fictício")).toBeTruthy();
  });
});

describe("A4: ações novas no bloco Ação no CRM só com a chave", () => {
  const node = (data) => ({ id: "c1", type: "crm", data });
  const lists = { stages: [], tags: [], queues: [], users: [{ id: 3, name: "Pessoa Fictícia" }], polos: [], agents: [], flows: [], funnel: {}, institutions: [] };
  const mount = (uiV2, data, update = vi.fn()) => { render(wrap(uiV2, <Inspector node={node(data)} update={update} remove={vi.fn()} lists={lists} nodes={[]} flowId={1} kind="flow" />)); return update; };

  it("com a chave: avisar a equipe, pausar, retomar, finalizar e tirar o responsável; o aviso explica que não leva dados da pessoa", () => {
    mount({ automacoes: true }, { action: "notify_team", audience: "user" });
    expect(screen.getByText(/Sem dados da pessoa/)).toBeTruthy();
    expect(screen.getByLabelText("Pessoa")).toBeTruthy();
    fireEvent.mouseDown(screen.getByLabelText("O que fazer"));
    const list = screen.getByRole("listbox");
    for (const l of ["Avisar a equipe", "Pausar as automações da conversa", "Retomar as automações da conversa", "Finalizar o atendimento", "Tirar o responsável do lead"]) expect(within(list).getByText(l)).toBeTruthy();
  });

  it("sem a chave: as ações de sempre", () => {
    mount({ automacoes: false }, { action: "add_note" });
    fireEvent.mouseDown(screen.getByLabelText("O que fazer"));
    expect(within(screen.getByRole("listbox")).queryByText("Avisar a equipe")).toBeNull();
  });
});
