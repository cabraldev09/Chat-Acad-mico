import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: () => Promise.resolve({ data: { users: [] } }) }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve(null)), default: () => null }));
vi.mock("../components/BrandLoader", () => ({ default: () => null }));
// the drawing itself is not under test: each block is drawn as its card, without the canvas
vi.mock("react-flow-renderer", () => {
  const ReactFlow = ({ nodes, nodeTypes, children }) => (
    <div>
      {nodes.map((n) => { const C = nodeTypes[n.type]; return <C key={n.id} id={n.id} data={n.data} />; })}
      {children}
    </div>
  );
  return { __esModule: true, default: ReactFlow, Background: () => null, Controls: () => null, MiniMap: () => null, ReactFlowProvider: ({ children }) => children, MarkerType: { ArrowClosed: "arrowclosed" }, Handle: () => null, Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" }, useUpdateNodeInternals: () => () => undefined };
});

import api from "../services/api";
import createAppTheme from "../theme";
import { confirmDialog } from "../components/ConfirmDialog";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import FlowBuilder from "../pages/Chatbot/FlowBuilder";
import { PALETTE_NOTE } from "../pages/Chatbot/nodes";

// Automações (PR 1): o editor (dados fictícios)
const GRAPH = { nodes: [{ id: "start", type: "start", x: 0, y: 0, data: {} }, { id: "m1", type: "message", x: 0, y: 120, data: { text: "Olá" } }], edges: [{ id: "e1", source: "start", target: "m1" }] };
const flowOf = (status) => ({ id: 5, name: "Boas-vindas", kind: "flow", status, entry: { type: "manual", keywords: [] }, whatsappId: null, graph: GRAPH, issues: [] });
const EVENTS = [{ key: "tag.added", label: "Etiqueta colocada", group: "Etiquetas", available: true, filters: [] }];
const TRIGGERS = [{ id: 11, name: "Etiqueta colocada", active: true, event: "tag.added", config: {}, flowId: 5 }];
let status;

beforeEach(() => {
  status = "published";
  api.get.mockReset(); api.post.mockReset(); api.put.mockReset();
  api.get.mockImplementation((url) => {
    if (url === "/flows/5") return Promise.resolve({ data: flowOf(status) });
    if (url === "/automation-events") return Promise.resolve({ data: EVENTS });
    if (url === "/automation-triggers") return Promise.resolve({ data: TRIGGERS });
    if (url === "/crm-funnel") return Promise.resolve({ data: { keys: [], stages: [] } });
    return Promise.resolve({ data: [] });
  });
  api.post.mockImplementation((url) => Promise.resolve({ data: url.endsWith("/unpublish") ? flowOf("draft") : url.endsWith("/publish") ? flowOf("published") : { issues: [] } }));
  api.put.mockImplementation(() => Promise.resolve({ data: flowOf(status) }));
});
afterEach(() => cleanup());

const wrap = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user: { id: 1, profile: "admin", role: "admin" } }}>
        <CompanyContext.Provider value={{ company: { uiV2: {} }, loaded: true, reload: () => Promise.resolve() }}>
          <WhatsAppsContext.Provider value={{ whatsApps: [], loading: false }}>
            <Route path="/chatbot/:id"><FlowBuilder /></Route>
          </WhatsAppsContext.Provider>
        </CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  </MemoryRouter>
);

describe("editor de automação", () => {
  it("o cartão de início diz quando começa", async () => {
    wrap("/chatbot/5");
    await waitFor(() => expect(screen.getByText("Quando: Etiqueta colocada")).toBeTruthy());
  });

  it("aberto pela aba Gatilhos, já mostra o início com os gatilhos da automação", async () => {
    wrap("/chatbot/5?inicio=1");
    await waitFor(() => expect(screen.getByText("Quando esta automação começa")).toBeTruthy());
    await waitFor(() => expect(screen.getByLabelText("Pausar o gatilho Etiqueta colocada")).toBeTruthy());
  });

  it("liga e desliga pelo editor, como na lista", async () => {
    wrap("/chatbot/5");
    const sw = await screen.findByLabelText("Desligar Boas-vindas");
    fireEvent.click(sw);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/5/unpublish", {}));
    expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({ title: "Desligar a automação?" }));
    const on = await screen.findByLabelText("Ligar Boas-vindas");
    fireEvent.click(on);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/5/publish", {}));
  });

  it("a paleta lembra do bloco de API", async () => {
    wrap("/chatbot/5");
    await waitFor(() => expect(screen.getAllByText(PALETTE_NOTE).length).toBeGreaterThan(0));
  });
});
