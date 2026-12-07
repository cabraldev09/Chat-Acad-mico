import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { TOKEN_MARKER, mcpCommand, mcpJson, mcpUrl } from "../utils/mcpConfig";

// "Operar pelo Claude" (Configurações > API e webhooks): o endereço do servidor MCP e a configuração para copiar, sem nenhum token.
vi.mock("../services/api", () => ({ default: { get: vi.fn(async () => ({ data: [{ key: "leads:read", label: "Ler leads" }] })), post: vi.fn(), delete: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../config", () => ({ getBackendUrl: () => "https://api.exemplo.com.br" }));

afterEach(cleanup);

describe("configuração do servidor MCP", () => {
  it("endereço, comando e arquivo com o marcador no lugar do token", () => {
    expect(mcpUrl("https://api.exemplo.com.br/")).toBe("https://api.exemplo.com.br/api/v1/mcp");
    expect(mcpCommand("https://api.exemplo.com.br")).toBe(`claude mcp add --transport http ingressa https://api.exemplo.com.br/api/v1/mcp --header "Authorization: Bearer ${TOKEN_MARKER}"`);
    const json = JSON.parse(mcpJson("https://api.exemplo.com.br"));
    expect(json.mcpServers.ingressa).toEqual({ type: "http", url: "https://api.exemplo.com.br/api/v1/mcp", headers: { Authorization: `Bearer ${TOKEN_MARKER}` } });
  });
  it("o bloco mostra o endereço, as ferramentas com o escopo e copia a configuração", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { OperateByClaude } = await import("../pages/Webhooks");
    render(<OperateByClaude />);
    expect(screen.getByText("Operar pelo Claude")).toBeTruthy();
    expect(screen.getByText("https://api.exemplo.com.br/api/v1/mcp")).toBeTruthy();
    expect(screen.getByText(/Nenhuma ferramenta matricula/)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText("Ler leads").length).toBe(2));
    fireEvent.click(screen.getAllByText("Copiar")[1]);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(mcpCommand("https://api.exemplo.com.br")));
    // the first import of the page of Webhooks (a heavy module) can take more than the 10 s of default when the whole suite runs in parallel
  }, 30000);
});
