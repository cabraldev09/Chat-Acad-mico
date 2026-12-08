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
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import Chatbot from "../pages/Chatbot";
import { addressOnly, exportable, groupsOf, readExport, EXPORT_FORMAT } from "../pages/Chatbot/FlowsV2";

// Automações, lista por grupo (paridade A5): dados fictícios
const flow = (id, name, folder, status = "draft", extra = {}) => ({
  id, name, folder, status, kind: "flow", version: 1, changed: false, errors: 0, blocks: 4, entry: { type: "manual", keywords: [] },
  stats: { started: 3, crm: 1, waiting: 1, done: 1, handoff: 0 }, ...extra,
});
const ROWS = [flow(1, "Boas-vindas", "Captação", "published"), flow(2, "Retomada", "Captação", "draft", { whatsappId: 7 }), flow(3, "Aviso de prova", null), flow(4, "Pesquisa", "Pós-venda", "draft", { errors: 2 })];
const admin = { id: 1, name: "Admin Teste", profile: "admin", role: "admin" };

const mount = (uiV2 = { automacoes: true }) => render(
  <MemoryRouter initialEntries={["/chatbot"]}>
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user: admin }}>
        <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}>
          <WhatsAppsContext.Provider value={{ whatsApps: [{ id: 7, name: "Número Fictício" }], loading: false }}>
            <Chatbot />
          </WhatsAppsContext.Provider>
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
    if (url === "/flows/1") return Promise.resolve({ data: { ...ROWS[0], whatsappId: 7, description: "Fictício", graph: { nodes: [{ id: "s", type: "start", data: {} }, { id: "w", type: "webhook", data: { url: "https://exemplo.test/x?token=abc1234&modo=1", body: "{\"chave\":\"abc1234\"}", headers: [{ name: "Authorization", value: "••••1234" }] } }], edges: [] } } });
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

  it("ligar pede confirmação dizendo o número e publica; desligar pede confirmação e despublica; erro de validação avisa sem ligar", async () => {
    const { confirmDialog } = await import("../components/ConfirmDialog");
    const lastAsk = () => confirmDialog.mock.calls.slice(-1)[0][0];
    const pause = () => new Promise((r) => setTimeout(r, 30));
    mount();
    await waitFor(() => expect(names().length).toBe(4));
    // turning on, answered "no": nothing is published
    answers.push(false);
    fireEvent.click(screen.getByRole("switch", { name: "Ligar Retomada" }));
    await waitFor(() => expect(confirmDialog).toHaveBeenCalled());
    expect(lastAsk()).toMatchObject({ title: "Ligar Retomada?", message: expect.stringContaining("no número Número Fictício") });
    await pause();
    expect(api.post).not.toHaveBeenCalled();
    // answered "yes": published
    answers.push(true);
    fireEvent.click(screen.getByRole("switch", { name: "Ligar Retomada" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/2/publish", {}));
    // a flow with no number says it answers on every number
    answers.push(false);
    fireEvent.click(screen.getByRole("switch", { name: "Ligar Aviso de prova" }));
    await waitFor(() => expect(lastAsk().message).toMatch("em todos os números"));
    await pause();
    api.post.mockClear();
    // turning off, "no" then "yes"
    answers.push(false);
    fireEvent.click(screen.getByRole("switch", { name: "Desligar Boas-vindas" }));
    await pause();
    expect(api.post).not.toHaveBeenCalled();
    answers.push(true);
    fireEvent.click(screen.getByRole("switch", { name: "Desligar Boas-vindas" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/1/unpublish", {}));
    // a validation error: told, nothing turned on
    api.post.mockRejectedValueOnce({ response: { status: 422, data: { error: "ERR_FLOW_HAS_ERRORS", issues: [{ level: "error" }, { level: "error" }, { level: "warning" }] } } });
    answers.push(true);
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
    expect(JSON.parse(text).graph.nodes[1].data.url).toBe("https://exemplo.test/");
    // the number goes in the file and comes back when it exists here; else every number
    expect(readExport(text, [7])).toMatchObject({ name: "Boas-vindas", folder: "Captação", whatsappId: 7 });
    expect(readExport(text, [8])).toMatchObject({ whatsappId: null, lostConnection: true });
  });

  it("erro ao carregar: aviso com tentar de novo", async () => {
    // the list of flows fails once (the section "Pronto para ativar" asks its own route, apart)
    const normal = api.get.getMockImplementation();
    let failed = false;
    api.get.mockImplementation((url, ...rest) => {
      if (url === "/flows" && !failed) { failed = true; return Promise.reject(new Error("fora do ar")); }
      return normal(url, ...rest);
    });
    mount();
    expect((await screen.findByRole("alert")).textContent).toMatch("Não foi possível carregar as automações.");
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(names().length).toBe(4));
  });
});

describe("automações: grupos, exportar e importar", () => {
  it("do endereço vai só o servidor: nada do caminho, de usuário:senha nem da consulta", () => {
    expect(addressOnly("https://user:senha123@api.exemplo.test:8443/v1/hooks/tok3n?abc123&k=v#x")).toBe("https://api.exemplo.test:8443/");
    expect(addressOnly("http://exemplo.test")).toBe("http://exemplo.test/");
    for (const bad of ["", "javascript:alert(1)", "ftp://x.test/a", "nada"]) expect(addressOnly(bad)).toBe("");
  });

  it("aviso de número perdido só quando o arquivo tinha um número", () => {
    const base = { formato: EXPORT_FORMAT, name: "F", graph: { nodes: [] } };
    expect(readExport(JSON.stringify({ ...base, whatsappId: null }), [7]).lostConnection).toBe(false);
    expect(readExport(JSON.stringify({ ...base, whatsappId: 7 }), [7])).toMatchObject({ whatsappId: 7, lostConnection: false });
    expect(readExport(JSON.stringify({ ...base, whatsappId: 9 }), [7]).lostConnection).toBe(true);
  });

  it("grupos em ordem alfabética, Sem grupo por último", () => {
    expect(groupsOf(ROWS)).toEqual([["Captação", 2], ["Pós-venda", 1], ["__none", 1]]);
  });

  it("o arquivo exportado volta igual na importação; outro arquivo é recusado", () => {
    const data = { name: "Fluxo", description: "d", folder: "G", entry: { type: "manual" }, graph: { nodes: [{ id: "t", type: "stage", data: { http: [{ url: "https://x.test/?k=segredo", headerValue: "segredo" }] } }], edges: [] } };
    const file = JSON.stringify(exportable(data));
    expect(file).not.toMatch(/segredo/);
    const back = readExport(file);
    expect(back.name).toBe("Fluxo");
    expect(back.graph.nodes[0].data.http[0].headerValue).toBe("");
    expect(JSON.parse(file).formato).toBe(EXPORT_FORMAT);
    for (const bad of ["{}", "nada", JSON.stringify({ formato: "outro", name: "x", graph: { nodes: [] } }), JSON.stringify({ formato: EXPORT_FORMAT, name: " ", graph: { nodes: [] } })]) expect(readExport(bad)).toBe(null);
  });
});

describe("automações: atalhos do topo", () => {
  it("cada atalho abre a criação já na escolha certa", async () => {
    mount();
    await waitFor(() => expect(names().length).toBe(4));
    fireEvent.click(screen.getByRole("button", { name: /Descrever e a IA cria/ }));
    expect((await screen.findAllByText("Como deve ser o atendimento?")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryAllByText("Como deve ser o atendimento?").length).toBe(0));
    fireEvent.click(screen.getByRole("button", { name: /Começar de um modelo/ }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/flow-templates"));
    expect(screen.getByRole("button", { name: "Criar" })).toBeTruthy();
    expect(screen.queryAllByText("Como deve ser o atendimento?").length).toBe(0);
  });

  it("as automações das etapas do funil ficam a um clique", async () => {
    mount();
    await waitFor(() => expect(names().length).toBe(4));
    const link = screen.getByRole("link", { name: /Automações das etapas do funil/ });
    expect(link.getAttribute("href")).toBe("/crm/automatizar");
  });
});
