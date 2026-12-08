import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: () => Promise.resolve({ data: { users: [] } }) }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve(null)), default: () => null }));

import api from "../services/api";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import StartTrigger, { entrySummary } from "../pages/Chatbot/StartTrigger";
import { triggerSummary } from "../pages/Chatbot/TriggerFields";
import Triggers from "../pages/Chatbot/Triggers";

// Automações (PR 1): o gatilho dentro do bloco de início (dados fictícios)
const EVENTS = [
  { key: "contact.created", label: "Novo contato", group: "Contatos", available: true },
  { key: "tag.added", label: "Etiqueta colocada", group: "Etiquetas", available: true, filters: [{ key: "tagId", label: "Etiqueta", kind: "tag" }] },
];
const TAGS = [{ id: 3, name: "Etiqueta Fictícia" }];
const TRIGGERS = [
  { id: 11, name: "Etiqueta colocada", active: true, event: "tag.added", eventLabel: "Etiqueta colocada", config: { tagId: 3 }, flowId: 5, flowName: "Boas-vindas", flowPublished: true, runCount: 2 },
  { id: 12, name: "Outro", active: true, event: "contact.created", eventLabel: "Novo contato", config: {}, flowId: 9, flowName: "Outro fluxo", flowPublished: true, runCount: 0 },
  { id: 13, name: "Comentário", active: true, event: "contact.created", eventLabel: "Novo contato", config: {}, flowId: null, flowName: null, flowPublished: false, runCount: 0 },
];
const admin = { id: 1, profile: "admin", role: "admin" };

beforeEach(() => {
  api.get.mockReset(); api.post.mockReset(); api.put.mockReset(); api.delete.mockReset();
  api.get.mockImplementation((url) => {
    if (url === "/automation-events") return Promise.resolve({ data: EVENTS });
    if (url === "/automation-triggers") return Promise.resolve({ data: TRIGGERS });
    if (url === "/tags") return Promise.resolve({ data: TAGS });
    return Promise.resolve({ data: [] });
  });
  api.post.mockResolvedValue({ data: { id: 20 } });
  api.put.mockResolvedValue({ data: {} });
  api.delete.mockResolvedValue({ data: { ok: true } });
});
afterEach(() => cleanup());

const wrap = (ui, path = "/chatbot/5") => {
  let location;
  render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider theme={createAppTheme("light")}>
        <AuthContext.Provider value={{ user: admin }}>
          <CompanyContext.Provider value={{ company: { uiV2: {} }, loaded: true, reload: () => Promise.resolve() }}>
            <WhatsAppsContext.Provider value={{ whatsApps: [{ id: 7, name: "Número Fictício", channel: "whatsapp" }], loading: false }}>
              {ui}
              <Route path="*" render={({ location: l }) => { location = l; return null; }} />
            </WhatsAppsContext.Provider>
          </CompanyContext.Provider>
        </AuthContext.Provider>
      </ThemeProvider>
    </MemoryRouter>
  );
  return () => location;
};
const pick = (label, option) => {
  fireEvent.mouseDown(screen.getByLabelText(label));
  fireEvent.click(within(screen.getByRole("listbox")).getByText(option));
};

describe("resumos", () => {
  it("o cartão de início diz quando a automação começa", () => {
    expect(entrySummary({ type: "first_message" })).toBe("Quando: a primeira mensagem da conversa chega");
    expect(entrySummary({ type: "keyword", keywords: ["bolsa", "valor"] })).toBe("Quando: a mensagem tem bolsa, valor");
    expect(entrySummary({ type: "any_message" })).toBe("Quando: chega qualquer mensagem sem fluxo em andamento");
    expect(entrySummary({ type: "manual" })).toBe("Só por gatilho, outro fluxo ou teste");
    expect(triggerSummary(TRIGGERS[0], EVENTS, { tags: TAGS })).toBe("Quando: Etiqueta colocada (Etiqueta Fictícia)");
    expect(triggerSummary(TRIGGERS[1], EVENTS, {})).toBe("Quando: Novo contato");
  });
});

describe("bloco de início", () => {
  const flow = { id: 5, name: "Boas-vindas", kind: "flow", entry: { type: "first_message", keywords: [] }, whatsappId: null };

  it("mensagem recebida: trocar para palavra-chave e salvar grava a entrada do fluxo", async () => {
    const onSaved = vi.fn();
    wrap(<StartTrigger flow={flow} onSaved={onSaved} onSummary={vi.fn()} />);
    expect(screen.getByText("Quando esta automação começa")).toBeTruthy();
    pick("Começa quando", "Mensagem recebida: palavra-chave");
    fireEvent.change(screen.getByLabelText("Palavras-chave"), { target: { value: "bolsa, valor" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar o início" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/flows/5", { entry: { type: "keyword", keywords: ["bolsa", "valor"] }, whatsappId: null }));
    expect(onSaved).toHaveBeenCalled();
  });

  it("lista só os gatilhos desta automação, com o resumo, e liga ou pausa", async () => {
    wrap(<StartTrigger flow={{ ...flow, entry: { type: "manual" } }} onSaved={vi.fn()} onSummary={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("Quando: Etiqueta colocada (Etiqueta Fictícia)")).toBeTruthy());
    expect(screen.queryByText("Quando: Novo contato")).toBeNull();
    fireEvent.click(screen.getByLabelText("Pausar o gatilho Etiqueta colocada"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/automation-triggers/11", { active: false }));
  });

  it("um acontecimento do sistema cria o gatilho ligado a esta automação", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/automation-events") return Promise.resolve({ data: EVENTS });
      if (url === "/automation-triggers") return Promise.resolve({ data: [] });
      if (url === "/tags") return Promise.resolve({ data: TAGS });
      return Promise.resolve({ data: [] });
    });
    wrap(<StartTrigger flow={flow} onSaved={vi.fn()} onSummary={vi.fn()} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/automation-events"));
    pick("Começa quando", "Um acontecimento do sistema");
    await waitFor(() => expect(screen.getByLabelText("Acontecimento")).toBeTruthy());
    pick("Acontecimento", "Etiqueta colocada");
    await waitFor(() => expect(screen.getByLabelText("Etiqueta (opcional)")).toBeTruthy());
    pick("Etiqueta (opcional)", "Etiqueta Fictícia");
    fireEvent.click(screen.getByRole("button", { name: "Salvar o gatilho" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/automation-triggers", { name: "Etiqueta colocada", event: "tag.added", flowId: 5, config: { tagId: 3 } }));
    // o fluxo deixa de começar pela mensagem: só o acontecimento o chama
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/flows/5", { entry: { type: "manual", keywords: [] }, whatsappId: null }));
  });

  it("o resumo vai para o cartão de início", async () => {
    const onSummary = vi.fn();
    wrap(<StartTrigger flow={{ ...flow, entry: { type: "manual" } }} onSaved={vi.fn()} onSummary={onSummary} />);
    await waitFor(() => expect(onSummary).toHaveBeenLastCalledWith("Quando: Etiqueta colocada (Etiqueta Fictícia)"));
  });
});

describe("aba Gatilhos", () => {
  it("abre o gatilho na automação, com o início selecionado", async () => {
    const where = wrap(<Triggers flows={[{ id: 5, name: "Boas-vindas", status: "published" }]} />, "/chatbot");
    await waitFor(() => expect(screen.getAllByText("Abrir na automação").length).toBe(2));
    fireEvent.click(screen.getAllByText("Abrir na automação")[0]);
    expect(where().pathname).toBe("/chatbot/5");
    expect(where().search).toBe("?inicio=1");
  });

  it("novo gatilho pergunta a automação e abre o início dela", async () => {
    const where = wrap(<Triggers flows={[{ id: 5, name: "Boas-vindas", status: "published" }]} />, "/chatbot");
    fireEvent.click(screen.getByRole("button", { name: "Novo gatilho" }));
    pick("Automação", "Boas-vindas");
    fireEvent.click(screen.getByRole("button", { name: "Abrir o início" }));
    expect(where().pathname).toBe("/chatbot/5");
    expect(where().search).toBe("?inicio=novo");
  });
});
