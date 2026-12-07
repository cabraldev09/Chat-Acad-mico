import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/saveBlob", () => ({ saveBlob: vi.fn() }));
const answers = [];
vi.mock("../components/ConfirmDialog", () => ({
  confirmDialog: vi.fn(() => Promise.resolve(answers.length ? answers.shift() : true)),
  promptDialog: vi.fn(() => Promise.resolve(answers.length ? answers.shift() : null)),
  default: () => null,
}));
vi.mock("../pages/Chatbot/Triggers", () => ({ default: () => <div>gatilhos</div> }));

import api from "../services/api";
import { toast } from "react-toastify";
import { saveBlob } from "../utils/saveBlob";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Chatbot from "../pages/Chatbot";
import { exportable, groupsOf, readExport, EXPORT_FORMAT } from "../pages/Chatbot/FlowsV2";

// Automações, lista por grupo (paridade A5): dados fictícios
const flow = (id, name, folder, status = "draft", extra = {}) => ({
  id, name, folder, status, kind: "flow", version: 1, changed: false, errors: 0, blocks: 4, entry: { type: "manual", keywords: [] },
  stats: { started: 3, crm: 1, waiting: 1, done: 1, handoff: 0 }, ...extra,
});
const ROWS = [flow(1, "Boas-vindas", "Captação", "published"), flow(2, "Retomada", "Captação"), flow(3, "Aviso de prova", null), flow(4, "Pesquisa", "Pós-venda", "draft", { errors: 2 })];
const admin = { id: 1, name: "Admin Teste", profile: "admin", role: "admin" };

const mount = (uiV2 = { automacoes: true }) => render(
  <MemoryRouter initialEntries={["/chatbot"]}>
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user: admin }}>
        <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}>
          <Chatbot />
        </CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  </MemoryRouter>
);
const names = () => [...document.querySelectorAll(".au-row-name")].map((n) => n.textContent);

beforeEach(() => {
  answers.length = 0;
  api.get.mockReset(); api.post.mockReset(); api.put.mockReset(); api.delete.mockReset();
  api.get.mockImplementation((url) => {
    if (url === "/flows") return Promise.resolve({ data: ROWS });
    if (url === "/flows/1") return Promise.resolve({ data: { ...ROWS[0], description: "Fictício", graph: { nodes: [{ id: "s", type: "start", data: {} }, { id: "w", type: "webhook", data: { url: "https://exemplo.test", headers: [{ name: "Authorization", value: "••••1234" }] } }], edges: [] } } });
    return Promise.resolve({ data: [] });
  });
  api.post.mockResolvedValue({ data: { id: 9 } });
  api.put.mockResolvedValue({ data: {} });
  api.delete.mockResolvedValue({ data: { ok: true } });
});
afterEach(() => cleanup());

describe("automações: lista por grupo atrás da chave ui_v2_automacoes", () => {
  it("chave desligada: os cartões de sempre, sem a lista nova", async () => {
    mount({ automacoes: false });
    await waitFor(() => expect(screen.getByText("Boas-vindas")).toBeTruthy());
    expect(document.querySelector(".au")).toBeNull();
    expect(screen.getByText("Novo fluxo")).toBeTruthy();
  });

  it("agrupa (com contagem), filtra pelo grupo e pela busca, e mostra o estado em texto", async () => {
    mount();
    await waitFor(() => expect(names().length).toBe(4));
    const side = screen.getByRole("navigation", { name: "Grupos" });
    expect([...side.querySelectorAll(".au-group")].map((b) => b.textContent)).toEqual(["Todas4", "Captação2", "Pós-venda1", "Sem grupo1"]);
    fireEvent.click(within(side).getByText("Captação"));
    expect(names()).toEqual(["Boas-vindas", "Retomada"]);
    fireEvent.click(within(side).getByText("Sem grupo"));
    expect(names()).toEqual(["Aviso de prova"]);
    fireEvent.click(within(side).getByText("Todas"));
    fireEvent.change(screen.getByLabelText("Buscar automação"), { target: { value: "retomada" } });
    expect(names()).toEqual(["Retomada"]);
    fireEvent.change(screen.getByLabelText("Buscar automação"), { target: { value: "xyz" } });
    expect(screen.getByText("Nenhuma automação com esse nome.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar automação"), { target: { value: "" } });
    const on = screen.getByRole("switch", { name: "Desligar Boas-vindas" });
    expect(on.getAttribute("aria-checked")).toBe("true");
    expect(within(on.closest("li")).getByText("Ligada")).toBeTruthy();
    expect(within(screen.getByRole("switch", { name: "Ligar Retomada" }).closest("li")).getByText("Desligada")).toBeTruthy();
  });

  it("ligar publica; desligar pede confirmação e despublica; erro de validação avisa sem ligar", async () => {
    mount();
    await waitFor(() => expect(names().length).toBe(4));
    fireEvent.click(screen.getByRole("switch", { name: "Ligar Retomada" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/2/publish", {}));
    answers.push(false);
    fireEvent.click(screen.getByRole("switch", { name: "Desligar Boas-vindas" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    answers.push(true);
    fireEvent.click(screen.getByRole("switch", { name: "Desligar Boas-vindas" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/1/unpublish", {}));
    api.post.mockRejectedValueOnce({ response: { status: 422, data: { error: "ERR_FLOW_HAS_ERRORS", issues: [{ level: "error" }, { level: "error" }, { level: "warning" }] } } });
    fireEvent.click(screen.getByRole("switch", { name: "Ligar Pesquisa" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Corrija 2 erro(s) no quadro antes de ligar."));
  });

  it("mover de grupo, duplicar e excluir usam as rotas de sempre", async () => {
    mount();
    await waitFor(() => expect(names().length).toBe(4));
    answers.push("Pós-venda");
    fireEvent.click(screen.getByLabelText("Mais ações de Aviso de prova"));
    fireEvent.click(await screen.findByText("Mover para grupo"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/flows/3", { folder: "Pós-venda" }));
    fireEvent.click(screen.getByLabelText("Mais ações de Aviso de prova"));
    fireEvent.click(await screen.findByText("Duplicar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/3/duplicate"));
    answers.push(true);
    fireEvent.click(screen.getByLabelText("Mais ações de Aviso de prova"));
    fireEvent.click(await screen.findByText("Excluir"));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/flows/3"));
  });

  it("exportar baixa o fluxo sem senha nem chave de API", async () => {
    mount();
    await waitFor(() => expect(names().length).toBe(4));
    fireEvent.click(screen.getByLabelText("Mais ações de Boas-vindas"));
    fireEvent.click(await screen.findByText("Exportar"));
    await waitFor(() => expect(saveBlob).toHaveBeenCalled());
    const [blob, name] = saveBlob.mock.calls[0];
    expect(name).toBe("boas-vindas.json");
    const text = await new Promise((resolve) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.readAsText(blob); });
    expect(text).not.toMatch(/1234/);
    expect(readExport(text)).toMatchObject({ name: "Boas-vindas", folder: "Captação" });
  });

  it("erro ao carregar: aviso com tentar de novo", async () => {
    api.get.mockImplementationOnce(() => Promise.reject(new Error("fora do ar")));
    mount();
    expect((await screen.findByRole("alert")).textContent).toMatch("Não foi possível carregar as automações.");
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(names().length).toBe(4));
  });
});

describe("automações: grupos, exportar e importar", () => {
  it("grupos em ordem alfabética, Sem grupo por último", () => {
    expect(groupsOf(ROWS)).toEqual([["Captação", 2], ["Pós-venda", 1], ["__none", 1]]);
  });

  it("o arquivo exportado volta igual na importação; outro arquivo é recusado", () => {
    const data = { name: "Fluxo", description: "d", folder: "G", entry: { type: "manual" }, graph: { nodes: [{ id: "t", type: "ai", data: { http: [{ url: "https://x.test", headerValue: "segredo" }] } }], edges: [] } };
    const file = JSON.stringify(exportable(data));
    expect(file).not.toMatch(/segredo/);
    const back = readExport(file);
    expect(back.name).toBe("Fluxo");
    expect(back.graph.nodes[0].data.http[0].headerValue).toBe("");
    expect(JSON.parse(file).formato).toBe(EXPORT_FORMAT);
    for (const bad of ["{}", "nada", JSON.stringify({ formato: "outro", name: "x", graph: { nodes: [] } }), JSON.stringify({ formato: EXPORT_FORMAT, name: " ", graph: { nodes: [] } })]) expect(readExport(bad)).toBe(null);
  });
});
