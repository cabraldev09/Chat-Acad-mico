import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("../config", () => ({ getBackendUrl: () => "http://api.test/" }));

import api from "../services/api";
import Setup from "../pages/Setup";
import { parseTeamCsv, roleOf } from "../pages/Setup/invites";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const STATUS = (steps = {}) => ({
  steps: { company: true, polos: false, team: false, whatsapp: false, ai: false, ...steps },
  ready: false,
  company: { name: "Rede Teste", configured: true },
  institutions: [{ id: 1, name: "Instituição principal", isDefault: true }],
  polos: 0,
  team: { total: 0, invited: 0 },
  connections: [],
  ai: { key: false, agents: [] },
});
const mockApi = (status, polos = []) => {
  api.get.mockImplementation((url) => {
    if (url === "/setup/status") return Promise.resolve({ data: status });
    if (url === "/polos") return Promise.resolve({ data: polos });
    if (url === "/company") return Promise.resolve({ data: { name: "Rede Teste", timezone: "America/Sao_Paulo" } });
    return Promise.resolve({ data: [] });
  });
};

describe("planilha da equipe do assistente", () => {
  it("lê nome, e-mail, perfil e polo; aceita cabeçalho, vírgula ou ponto e vírgula e perfis escritos de vários jeitos", () => {
    const polos = [{ id: 7, name: "Centro" }];
    const rows = parseTeamCsv("Nome;E-mail;Perfil;Polo\nAna Lima;Ana@Exemplo.com;Consultora;centro\nBruno Reis,bruno@exemplo.com,Coordenação,\nCarla;carla@x;Gerente;Norte", polos);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ name: "Ana Lima", email: "ana@exemplo.com", role: "consultor", poloId: 7, problems: [] });
    expect(rows[1]).toMatchObject({ role: "coordenacao", poloId: null, problems: [] });
    expect(rows[2].problems).toEqual(["e-mail", "perfil", "polo não encontrado"]);
    expect(roleOf("TUTORA")).toBe("tutor");
    expect(roleOf("Acadêmico")).toBe("academico");
  });
});

describe("assistente de implantação", () => {
  it("abre no primeiro passo que falta, mostra o que foi feito e o que falta, e anda pelos passos", async () => {
    mockApi(STATUS());
    render(<MemoryRouter><Setup /></MemoryRouter>);
    await screen.findByText("Assistente de implantação");
    // the company is done: it opens on Polos
    await screen.findByText("Cadastrar polo");
    expect(screen.getAllByText("Feito").length).toBe(1);
    expect(screen.getByText("Opcional")).toBeTruthy();
    fireEvent.click(screen.getByText("Próximo passo"));
    await screen.findByText("Convidar uma pessoa");
    fireEvent.click(screen.getByText("Próximo passo"));
    await screen.findByText("Abrir Conexões");
    fireEvent.click(screen.getByText("Próximo passo"));
    await screen.findByText("Criar o agente comercial");
    // not ready yet: "Concluir" waits
    expect(screen.getByText("Concluir").closest("button").disabled).toBe(true);
  });

  it("convidar: manda nome, e-mail, perfil e polo e mostra o link de uso único para copiar", async () => {
    mockApi(STATUS({ polos: true }), [{ id: 3, name: "Centro" }]);
    api.post.mockResolvedValue({ data: { userId: 9, name: "Ana Lima", email: "ana@exemplo.com", role: "consultor", poloId: 3, link: "http://front/redefinir-senha/abc", mailed: false } });
    render(<MemoryRouter><Setup /></MemoryRouter>);
    await screen.findByText("Convidar uma pessoa");
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana Lima" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@exemplo.com" } });
    fireEvent.click(screen.getByText("Convidar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/invites", { name: "Ana Lima", email: "ana@exemplo.com", role: "consultor", poloId: null }));
    await screen.findByText("http://front/redefinir-senha/abc");
    expect(screen.getByText(/envie o link você mesmo/)).toBeTruthy();
  });

  it("planilha: convida as linhas certas e deixa na caixa as que não foram, com o motivo de cada uma", async () => {
    mockApi(STATUS({ polos: true }), [{ id: 3, name: "Centro" }]);
    api.post.mockImplementation((url, body) => (body.email === "carla@x.com"
      ? Promise.reject({ response: { status: 409, data: { error: "ERR_USER_EMAIL_EXISTS" } } })
      : Promise.resolve({ data: { userId: 9, name: body.name, email: body.email, role: body.role, poloId: body.poloId, link: "http://front/redefinir-senha/abc", mailed: false } })));
    render(<MemoryRouter><Setup /></MemoryRouter>);
    const box = await screen.findByLabelText("Planilha da equipe");
    const sheet = ["Ana Lima;ana@x.com;Consultor;Centro", "Bruno Reis;bruno@x.com;Consultor;Norte", "Carla Dias;carla@x.com;Tutor;Centro", "Davi;;Consultor;Centro"];
    fireEvent.change(box, { target: { value: sheet.join("\n") } });
    fireEvent.click(screen.getByText("Convidar 2 da planilha"));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    // the lines not invited stay in the box (the invited one leaves), each with its reason
    await waitFor(() => expect(screen.getByLabelText("Planilha da equipe").value).toBe([sheet[1], sheet[2], sheet[3]].join("\n")));
    expect(screen.getByText(/Não convidado: Já existe outra pessoa com este e-mail/)).toBeTruthy();
    expect(screen.getByText(/Corrija: polo não encontrado/)).toBeTruthy();
    // a line refused by the server is not sent again until it is changed
    expect(screen.queryByText(/Convidar \d+ da planilha/)).toBeNull();
    const { toast } = await import("react-toastify");
    expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/3 linha\(s\) não convidada\(s\)/));
  });

  it("empresa ainda não salva: não diz \"Tudo salvo.\"", async () => {
    mockApi({ ...STATUS({ company: false }), company: { name: "", configured: false } });
    api.get.mockImplementation((url) => {
      if (url === "/setup/status") return Promise.resolve({ data: { ...STATUS({ company: false }), company: { name: "", configured: false } } });
      if (url === "/company") return Promise.resolve({ data: { name: "", timezone: "America/Sao_Paulo" } });
      return Promise.resolve({ data: [] });
    });
    render(<MemoryRouter><Setup /></MemoryRouter>);
    await screen.findByText("Dados da empresa");
    await screen.findByText(/Preencha os dados e clique em Salvar/);
    expect(screen.queryByText("Tudo salvo.")).toBeNull();
  });

  it("instalação pronta: Concluir liberado", async () => {
    mockApi({ ...STATUS({ polos: true, team: true, whatsapp: true }), ready: true });
    render(<MemoryRouter><Setup /></MemoryRouter>);
    await screen.findByText(/O sistema já está pronto/);
  });
});
