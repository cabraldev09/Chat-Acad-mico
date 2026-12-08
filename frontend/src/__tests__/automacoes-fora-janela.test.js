import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@material-ui/core/styles";

const templates = [{ name: "aviso_matricula", language: "pt_BR", category: "UTILITY", body: "Olá {{1}}, seu curso {{2}}.", params: 2 }];
vi.mock("../services/api", () => ({ default: { get: vi.fn((url) => Promise.resolve({ data: url === "/campaigns/templates" ? { templates } : [] })), post: vi.fn(), put: vi.fn() } }));
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Inspector from "../pages/Chatbot/Inspector";
import { BLOCKS, defaultData, paletteFor } from "../pages/Chatbot/nodes";

// Blocos que alcançam o lead fora das 24 h, campos personalizados, tarefa, anexo por endereço, espera com janela e repetição (dados fictícios)
afterEach(() => cleanup());
const lists = {
  stages: [], tags: [], queues: [], users: [{ id: 7, name: "Pessoa Fictícia" }], polos: [], agents: [], flows: [], funnel: {}, institutions: [],
  connections: [{ id: 3, name: "Oficial Fictício", channel: "whatsapp_cloud" }, { id: 4, name: "QR Fictício", channel: "whatsapp" }, { id: 5, name: "Oficial Dois", channel: "whatsapp_cloud" }],
  leadFields: [{ id: 1, code: "empresa", name: "Empresa", type: "text", active: true }],
};
const mount = (node, update = vi.fn()) => {
  render(
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user: { id: 1, profile: "admin", role: "admin" } }}>
        <CompanyContext.Provider value={{ company: { uiV2: {} }, loaded: true, reload: () => Promise.resolve() }}>
          <Inspector node={node} update={update} remove={vi.fn()} lists={lists} nodes={[node]} flowId={1} kind="flow" />
        </CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  );
  return update;
};
const last = (update) => update.mock.calls.slice(-1)[0][1];

describe("blocos novos na paleta", () => {
  it("Modelo aprovado e Repetir para cada item existem e começam vazios", () => {
    expect(BLOCKS.template.title).toBe("Modelo aprovado");
    expect(BLOCKS.loop.title).toBe("Repetir para cada item");
    const all = paletteFor("flow").flatMap(([, types]) => types);
    expect(all).toContain("template");
    expect(all).toContain("loop");
    expect(defaultData("loop")).toEqual({ list: "", saveTo: "item" });
    expect(defaultData("template")).toEqual({ whatsappId: null, name: "", language: "pt_BR", body: "", params: [] });
  });
});

describe("bloco Modelo aprovado", () => {
  it("lista só as conexões oficiais, lê os modelos e cria um campo por variável", async () => {
    const update = mount({ id: "t", type: "template", data: defaultData("template") });
    fireEvent.mouseDown(screen.getByLabelText("Conexão oficial"));
    const options = screen.getByRole("listbox");
    expect(within(options).queryByText("QR Fictício")).toBeNull();
    expect(within(options).getByText("Oficial Fictício")).toBeTruthy();
    fireEvent.click(within(options).getByText("Oficial Dois"));
    expect(last(update)).toEqual({ whatsappId: 5 });
  });

  it("escolher o modelo guarda o texto e as variáveis", async () => {
    const update = mount({ id: "t", type: "template", data: { ...defaultData("template"), whatsappId: 3 } });
    await waitFor(() => expect(screen.getByLabelText("Modelo")).toBeTruthy());
    fireEvent.mouseDown(screen.getByLabelText("Modelo"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText(/aviso_matricula/));
    expect(last(update)).toEqual({ name: "aviso_matricula", language: "pt_BR", body: "Olá {{1}}, seu curso {{2}}.", params: ["{{primeiro_nome}}", ""] });
  });
});

describe("campos personalizados e condições novas", () => {
  it("a Condição oferece anexo na mensagem, lead existe e os campos personalizados", () => {
    mount({ id: "c", type: "condition", data: { rules: [{ id: "r1", label: "R", all: [{ field: "tag", op: "contains", value: "" }] }] } });
    fireEvent.mouseDown(screen.getByLabelText("Quando"));
    const list = screen.getByRole("listbox");
    expect(within(list).getByText("A última mensagem tem anexo")).toBeTruthy();
    expect(within(list).getByText("O lead existe no CRM")).toBeTruthy();
    expect(within(list).getByText("Campo do lead: Empresa")).toBeTruthy();
  });

  it("a Pergunta aberta pode guardar num campo personalizado", () => {
    const update = mount({ id: "a", type: "ask", data: { text: "Qual a empresa?", field: "nome", validate: "text" } });
    fireEvent.mouseDown(screen.getByLabelText("Onde guardar a resposta"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Empresa (campo personalizado do lead)"));
    expect(last(update)).toEqual({ field: "cf_empresa" });
  });
});

describe("tarefa, anexo por endereço, janela e repetição", () => {
  it("Criar tarefa escolhe tipo, prioridade e quem faz", () => {
    const update = mount({ id: "k", type: "crm", data: { action: "create_task", title: "Ligar" } });
    fireEvent.mouseDown(screen.getByLabelText("Quem faz"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Uma pessoa"));
    expect(last(update)).toEqual({ assignee: "user", userId: 7 });
    expect(screen.getByLabelText("Tipo da tarefa")).toBeTruthy();
    expect(screen.getByLabelText("Prioridade")).toBeTruthy();
  });

  it("Mensagem com anexo por endereço avisa quando não é https", () => {
    mount({ id: "m", type: "message", data: { text: "Seu boleto", mediaUrl: "http://exemplo.test/a.pdf", mediaKind: "file" } });
    expect(screen.getByText(/precisa começar com https/)).toBeTruthy();
  });

  it("Espera com janela de horário", () => {
    const update = mount({ id: "d", type: "delay", data: { seconds: 3600, unit: "hours" } });
    fireEvent.click(screen.getByLabelText("Continuar só dentro de um horário"));
    expect(last(update)).toEqual({ window: { from: "09:00", to: "11:00" } });
  });

  it("Repetir para cada item: lista e onde guardar", () => {
    const update = mount({ id: "l", type: "loop", data: defaultData("loop") });
    fireEvent.change(screen.getByLabelText("Variável com a lista"), { target: { value: "cursos escolhidos" } });
    expect(last(update)).toEqual({ list: "cursosescolhidos" });
    expect(screen.getByText(/até 50 itens/)).toBeTruthy();
  });
});
