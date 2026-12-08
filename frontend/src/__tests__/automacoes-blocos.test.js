import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: [] })), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
import api from "../services/api";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Inspector from "../pages/Chatbot/Inspector";
import { TRANSFER_LABEL, delayParts, durationText, MEDIA_RULES, mediaKindOf, mediaProblem } from "../pages/Chatbot/nodes";

// Automações (PR 1): espera, anexo, etiqueta nova e transferência (dados fictícios)
afterEach(() => cleanup());
beforeEach(() => { api.post.mockReset(); });
const lists = { stages: [], tags: [{ id: 3, name: "Etiqueta Fictícia" }], queues: [], users: [], polos: [], agents: [], flows: [], funnel: {}, institutions: [] };
const admin = { id: 1, profile: "admin", role: "admin" };
const mount = (node, update = vi.fn(), user = admin) => {
  render(
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user }}>
        <CompanyContext.Provider value={{ company: { uiV2: {} }, loaded: true, reload: () => Promise.resolve() }}>
          <Inspector node={node} update={update} remove={vi.fn()} lists={lists} nodes={[node]} flowId={1} kind="flow" />
        </CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  );
  return update;
};

describe("espera em segundos, minutos, horas ou dias", () => {
  it("lê o campo antigo em minutos e escreve o tempo em segundos", () => {
    expect(delayParts({ minutes: 5 })).toEqual({ value: 5, unit: "minutes" });
    expect(delayParts({ seconds: 7200, unit: "hours" })).toEqual({ value: 2, unit: "hours" });
    expect(delayParts({ seconds: 90 })).toEqual({ value: 90, unit: "seconds" });
    expect(durationText(30)).toBe("30 s");
    expect(durationText(300)).toBe("5 min");
    expect(durationText(7200)).toBe("2 h");
    expect(durationText(172800)).toBe("2 dias");
    expect(durationText(86400)).toBe("1 dia");
  });

  it("trocar a unidade mantém o número e grava os segundos", () => {
    const update = mount({ id: "w", type: "delay", data: { minutes: 5 } });
    fireEvent.mouseDown(screen.getByLabelText("Unidade"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Horas"));
    expect(update).toHaveBeenLastCalledWith("w", { seconds: 18000, unit: "hours", minutes: undefined });
  });
});

describe("mensagem com anexo", () => {
  it("o tipo vem do arquivo e o tamanho é conferido", () => {
    expect(mediaKindOf({ type: "image/png", name: "a.png" })).toBe("image");
    expect(mediaKindOf({ type: "audio/ogg", name: "a.ogg" })).toBe("audio");
    expect(mediaKindOf({ type: "video/mp4", name: "a.mp4" })).toBe("video");
    expect(mediaKindOf({ type: "application/pdf", name: "a.pdf" })).toBe("file");
    expect(mediaProblem({ type: "image/png", name: "a.png", size: 1000 })).toBe("");
    expect(mediaProblem({ type: "image/png", name: "a.png", size: MEDIA_RULES.image.max + 1 })).toMatch(/5 MB/);
    expect(mediaProblem({ type: "application/x-msdownload", name: "a.exe", size: 10 })).toMatch(/tipo/);
  });

  it("envia o arquivo e guarda o nome no bloco", async () => {
    api.post.mockResolvedValue({ data: { filename: "1-abc.png", originalname: "folder.png", mimetype: "image/png" } });
    const update = mount({ id: "m", type: "message", data: { text: "Oi" } });
    const input = screen.getByTestId("media-input");
    fireEvent.change(input, { target: { files: [new File(["x"], "folder.png", { type: "image/png" })] } });
    await waitFor(() => expect(update).toHaveBeenCalledWith("m", { media: { url: "1-abc.png", name: "folder.png", kind: "image" } }));
    expect(api.post.mock.calls[0][0]).toBe("/uploads");
  });

  it("com anexo, mostra o nome e permite tirar", () => {
    const update = mount({ id: "m", type: "message", data: { text: "", media: { url: "1-abc.png", name: "folder.png", kind: "image" } } });
    expect(screen.getByText("folder.png")).toBeTruthy();
    expect(screen.getByLabelText("Legenda (opcional)")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Tirar o anexo"));
    expect(update).toHaveBeenLastCalledWith("m", { media: null });
  });
});

describe("ação no CRM: etiqueta nova", () => {
  it("a gestão pode digitar uma etiqueta que é criada se não existir", () => {
    const update = mount({ id: "c", type: "crm", data: { action: "add_tag" } });
    fireEvent.click(screen.getByLabelText("Criar a etiqueta se não existir"));
    expect(update).toHaveBeenLastCalledWith("c", { createTag: true, tagId: null });
  });

  it("quem não cria etiquetas não vê a opção", () => {
    mount({ id: "c", type: "crm", data: { action: "add_tag" } }, vi.fn(), { id: 2, profile: "user", role: "consultor" });
    expect(screen.queryByLabelText("Criar a etiqueta se não existir")).toBeNull();
  });

  it("com a opção ligada, pede o nome da etiqueta", () => {
    const update = mount({ id: "c", type: "crm", data: { action: "add_tag", createTag: true, tagName: "" } });
    fireEvent.change(screen.getByLabelText("Nome da etiqueta"), { target: { value: "Bolsista" } });
    expect(update).toHaveBeenLastCalledWith("c", { tagName: "Bolsista" });
  });
});

describe("transferir", () => {
  it("oferece a coordenação do polo do aluno", () => {
    expect(TRANSFER_LABEL.polo_coordenacao).toBe("Coordenação do polo do aluno");
  });
});

describe("lista nova de automações é o padrão", () => {
  it("sem a chave, ou sem resposta do servidor, a tela nova aparece; false desliga; as outras telas não mudam", async () => {
    const { resolveUiV2 } = await import("../hooks/useUiV2");
    expect(resolveUiV2({ flags: {}, screen: "automacoes" })).toBe(true);
    expect(resolveUiV2({ flags: undefined, screen: "automacoes" })).toBe(true);
    expect(resolveUiV2({ flags: { automacoes: false }, screen: "automacoes" })).toBe(false);
    expect(resolveUiV2({ flags: { automacoes: true }, screen: "automacoes" })).toBe(true);
    expect(resolveUiV2({ flags: {}, screen: "caixa" })).toBe(false);
    expect(resolveUiV2({ flags: undefined, screen: "menu" })).toBe(false);
    // a pré-visualização "off" do administrador continua desligando
    expect(resolveUiV2({ flags: {}, screen: "automacoes", admin: true, preview: "off" })).toBe(false);
  });
});
