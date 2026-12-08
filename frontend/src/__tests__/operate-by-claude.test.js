import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route } from "react-router-dom";

import { TOKEN_MARKER, mcpCommand, mcpJson, mcpOAuthCommand, mcpUrl, MCP_EXAMPLES } from "../utils/mcpConfig";

// "Conectar um assistente de IA" (Configurações > API e webhooks e Meu perfil), a tela de Permitir (/conectar-assistente) e
// "Assistentes conectados". Nenhum token aparece na tela.
const apiMock = vi.hoisted(() => ({ get: null, post: null }));
vi.mock("../services/api", () => ({
  default: {
    get: (...a) => apiMock.get(...a),
    post: (...a) => apiMock.post(...a),
    delete: vi.fn(),
    put: vi.fn(),
  },
}));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock("../config", () => ({ getBackendUrl: () => "https://api.exemplo.com.br" }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(async () => true) }));

afterEach(cleanup);

const CONNECTIONS = [{ id: 4, assistente: "Claude", endereco: "claude.ai", usuarioId: 5, usuario: "Ana", permissoes: ["mcp:read", "mcp:write"], conectadoEm: "2026-12-01T10:00:00Z", ultimoUso: null }];
const baseGet = async (url) => {
  if (url === "/api-tokens/scopes") return { data: [{ key: "leads:read", label: "Ler leads" }] };
  if (url === "/oauth/connections") return { data: { conexoes: CONNECTIONS } };
  return { data: {} };
};

describe("configuração do servidor MCP", () => {
  it("endereço, comando com a conta (sem cabeçalho) e com token (com o marcador)", () => {
    expect(mcpUrl("https://api.exemplo.com.br/")).toBe("https://api.exemplo.com.br/api/v1/mcp");
    expect(mcpOAuthCommand("https://api.exemplo.com.br")).toBe("claude mcp add --transport http ingressa https://api.exemplo.com.br/api/v1/mcp");
    expect(mcpCommand("https://api.exemplo.com.br")).toBe(`claude mcp add --transport http ingressa https://api.exemplo.com.br/api/v1/mcp --header "Authorization: Bearer ${TOKEN_MARKER}"`);
    const json = JSON.parse(mcpJson("https://api.exemplo.com.br"));
    expect(json.mcpServers.ingressa).toEqual({ type: "http", url: "https://api.exemplo.com.br/api/v1/mcp", headers: { Authorization: `Bearer ${TOKEN_MARKER}` } });
    expect(MCP_EXAMPLES.some((e) => /agente de secretaria/.test(e))).toBe(true);
  });
  it("o bloco mostra o endereço, o passo a passo, os exemplos, as conexões de todos e copia o comando", async () => {
    apiMock.get = vi.fn(baseGet);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { OperateByClaude } = await import("../pages/Webhooks");
    render(<OperateByClaude />);
    expect(screen.getByText("Conectar um assistente de IA")).toBeTruthy();
    expect(screen.getByText("https://api.exemplo.com.br/api/v1/mcp")).toBeTruthy();
    expect(screen.getByText(/não matricula, não apaga e não envia mensagem a lead/)).toBeTruthy();
    expect(screen.getByText(/Quais leads estão parados há 7 dias/)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText(/token com Ler leads/).length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByText(/de Ana/)).toBeTruthy());
    expect(apiMock.get).toHaveBeenCalledWith("/oauth/connections", { params: { todos: "1" } });
    fireEvent.click(screen.getAllByText("Copiar")[1]);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(mcpOAuthCommand("https://api.exemplo.com.br")));
    // the first import of the page of Webhooks (a heavy module) can take more than the 10 s of default when the whole suite runs in parallel
  }, 30000);
});

describe("Assistentes conectados", () => {
  it("lista as minhas conexões e desconecta", async () => {
    apiMock.get = vi.fn(baseGet);
    apiMock.post = vi.fn(async () => ({ data: { ok: true } }));
    const { default: ConnectedAssistants } = await import("../components/ConnectedAssistants");
    render(<ConnectedAssistants />);
    await waitFor(() => expect(screen.getByText("Claude")).toBeTruthy());
    expect(screen.getByText(/consulta e age/)).toBeTruthy();
    expect(apiMock.get).toHaveBeenCalledWith("/oauth/connections", { params: {} });
    fireEvent.click(screen.getByText("Desconectar"));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith("/oauth/connections/4/revoke"));
    await waitFor(() => expect(screen.getByText("Nenhum assistente conectado.")).toBeTruthy());
  });
  it("erro ao carregar: mensagem e tentar de novo", async () => {
    apiMock.get = vi.fn(async () => { throw new Error("x"); });
    const { default: ConnectedAssistants } = await import("../components/ConnectedAssistants");
    render(<ConnectedAssistants />);
    await waitFor(() => expect(screen.getByText(/Não foi possível carregar/)).toBeTruthy());
    expect(screen.getByText("Tentar de novo")).toBeTruthy();
  });
});

describe("tela de Permitir (/conectar-assistente)", () => {
  const QUERY = "?response_type=code&client_id=mcp_1&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&state=s1&code_challenge=abc&code_challenge_method=S256&outro=x";
  const renderPage = async (auth = { isAuth: true, loading: false, user: { name: "Ana", role: "consultor" } }) => {
    const { default: Page } = await import("../pages/ConnectAssistant");
    const { AuthContext } = await import("../context/Auth/AuthContext");
    return render(
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[`/conectar-assistente${QUERY}`]}>
          <Route path="/conectar-assistente" component={Page} />
          <Route path="/login" render={({ location }) => <div>login de {location.state.from.pathname}</div>} />
        </MemoryRouter>
      </AuthContext.Provider>
    );
  };
  it("sem login: vai para o login e guarda a volta", async () => {
    await renderPage({ isAuth: false, loading: false, user: {} });
    expect(screen.getByText("login de /conectar-assistente")).toBeTruthy();
  });
  it("mostra o assistente, o endereço e as permissões; Permitir manda só os parâmetros do pedido", async () => {
    apiMock.get = vi.fn(async () => ({
      data: { assistente: "Claude", endereco: "claude.ai", local: false, permissoes: [{ key: "mcp:read", label: "Consultar leads" }], ferramentas: [{ nome: "buscar_lead", altera: false }, { nome: "criar_tarefa", altera: true }] },
    }));
    apiMock.post = vi.fn(async () => ({ data: { redirectTo: "https://claude.ai/cb?code=x&state=s1" } }));
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", { value: { ...original, assign }, configurable: true });
    try {
      await renderPage();
      await waitFor(() => expect(screen.getByText("Conectar Claude?")).toBeTruthy());
      expect(screen.getByText("claude.ai")).toBeTruthy();
      expect(screen.getByText("Consultar leads")).toBeTruthy();
      expect(screen.getByText(/2 ferramentas pelo seu perfil, 1 delas mudam dados/)).toBeTruthy();
      // the name is what the assistant says it is: the page says so, and the address it goes back to stands out
      expect(screen.getByText(/informado pelo próprio assistente, não verificado/)).toBeTruthy();
      expect(screen.getByTestId("endereco-de-volta").textContent).toBe("claude.ai");
      // exact about messages: the assistant sends none, but moving a stage may set off the team's automations
      expect(screen.getByText(/não envia mensagem a lead/)).toBeTruthy();
      expect(screen.getByText(/pode disparar automações já configuradas pela equipe/)).toBeTruthy();
      expect(screen.queryByText(/nunca envia mensagem a um lead/)).toBeNull();
      const params = apiMock.get.mock.calls[0][1].params;
      expect(params.outro).toBeUndefined();
      expect(params.client_id).toBe("mcp_1");
      fireEvent.click(screen.getByText("Permitir"));
      await waitFor(() => expect(assign).toHaveBeenCalledWith("https://claude.ai/cb?code=x&state=s1"));
      expect(apiMock.post).toHaveBeenCalledWith("/oauth/authorize/approve", params);
    } finally {
      Object.defineProperty(window, "location", { value: original, configurable: true });
    }
  });
  it("pedido inválido: explica e não mostra Permitir", async () => {
    apiMock.get = vi.fn(async () => { const e = new Error("x"); e.response = { status: 400, data: { error: "ERR_OAUTH_INVALID_CLIENT" } }; throw e; });
    await renderPage();
    await waitFor(() => expect(screen.getByText("Não foi possível conectar o assistente")).toBeTruthy());
    expect(screen.queryByText("Permitir")).toBeNull();
  });
});
