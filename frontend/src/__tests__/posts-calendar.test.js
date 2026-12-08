import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import Posts from "../pages/Posts";
import { setAppTz } from "../utils/appTime";
import { dayKey, fromLocalParts, groupByDay, kindOf, kindsOf, maxFiles, pageState, toLocalParts, weekDays, weekLabel, weekStartOf } from "../pages/Posts/calendar";
import { destinationChoices, emptyForm } from "../pages/Posts/publication";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("publicações: as redes", () => {
  it("cada rede tem os seus tipos e as suas contas", () => {
    expect(kindsOf("instagram").map((k) => k.value)).toEqual(["image", "carousel", "reel", "story"]);
    expect(kindsOf("facebook").map((k) => k.value)).toEqual(["text", "image", "video"]);
    expect(kindOf("image", "facebook").label).toBe("Fotos");
    expect(kindOf("image", "instagram").label).toBe("Imagem");
    expect(maxFiles(kindOf("text", "facebook"))).toBe(0);
    expect(maxFiles(kindOf("image", "facebook"))).toBe(10);
    expect(maxFiles(kindOf("video", "facebook"))).toBe(1);
    const overview = { connections: [{ id: 7, network: "instagram", name: "IG" }, { id: 8, network: "facebook", name: "Página" }] };
    expect(destinationChoices(overview).filter((c) => c.network === "facebook").map((c) => c.whatsappId)).toEqual([8]);
    // uma conta só no total: já vem escolhida; duas ou mais, a pessoa escolhe
    expect(emptyForm({ connections: [overview.connections[1]] }).destinations).toMatchObject([{ network: "facebook", whatsappId: 8 }]);
    expect(emptyForm(overview).destinations).toEqual([]);
  });
});

describe("calendário das publicações: a semana", () => {
  it("a semana começa na segunda", () => {
    const start = weekStartOf(new Date(2027, 2, 10, 15, 30));
    expect(dayKey(start)).toBe("2027-03-08");
    expect(start.getHours()).toBe(0);
    expect(dayKey(weekStartOf(new Date(2027, 2, 14, 23, 0)))).toBe("2027-03-08");
    expect(weekDays(start).map(dayKey)).toEqual(["2027-03-08", "2027-03-09", "2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13", "2027-03-14"]);
  });
  it("o título da semana em português", () => {
    expect(weekLabel(new Date(2027, 2, 8))).toBe("8 a 14 de março de 2027");
    expect(weekLabel(new Date(2027, 1, 22))).toBe("22 a 28 de fevereiro de 2027");
    expect(weekLabel(new Date(2027, 2, 29))).toBe("29 de março a 4 de abril de 2027");
    expect(weekLabel(new Date(2026, 11, 28))).toBe("28 de dezembro de 2026 a 3 de janeiro de 2027");
  });
  it("cada post no seu dia, em ordem de horário; rascunho sem data à parte", () => {
    const days = weekDays(new Date(2027, 2, 8));
    const posts = [
      { id: 1, status: "scheduled", scheduledAt: new Date(2027, 2, 9, 18, 0).toISOString() },
      { id: 2, status: "scheduled", scheduledAt: new Date(2027, 2, 9, 9, 0).toISOString() },
      { id: 3, status: "published", scheduledAt: new Date(2027, 2, 9, 8, 0).toISOString(), publishedAt: new Date(2027, 2, 10, 8, 5).toISOString() },
      { id: 4, status: "draft", scheduledAt: null },
    ];
    const { byDay, undated } = groupByDay(posts, days);
    expect(byDay["2027-03-09"].map((p) => p.id)).toEqual([2, 1]);
    expect(byDay["2027-03-10"].map((p) => p.id)).toEqual([3]);
    expect(undated.map((p) => p.id)).toEqual([4]);
  });
  it("estado da tela: carregando, erro, vazio ou com posts", () => {
    expect(pageState({ loading: true, error: false, posts: null })).toBe("loading");
    expect(pageState({ loading: false, error: true, posts: null })).toBe("error");
    expect(pageState({ loading: false, error: false, posts: [] })).toBe("empty");
    expect(pageState({ loading: false, error: false, posts: [{ id: 1 }] })).toBe("ready");
  });
  it("dia e hora do formulário vão e voltam em hora local", () => {
    const iso = fromLocalParts("2027-03-09", "18:30");
    expect(toLocalParts(iso)).toEqual({ day: "2027-03-09", time: "18:30" });
    expect(fromLocalParts("", "18:30")).toBeNull();
  });
});

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const overview = { isAdmin: true, connections: [{ id: 7, name: "Instagram @escola", username: "@escola", status: "CONNECTED" }], polos: [], publishing: { instagram: false, facebook: true, tiktok: true } };
const mount = () => render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user: { id: 1, profile: "admin", queues: [] } }}>
      <MemoryRouter initialEntries={["/publicacoes"]}><Posts /></MemoryRouter>
    </AuthContext.Provider>
  </ThemeProvider>
);
const routes = (posts) => (url) => {
  if (url === "/posts/overview") return Promise.resolve({ data: overview });
  if (url === "/posts/summary") return Promise.resolve({ data: { scheduled: 0, failed: 0, draft: 0, publishedWeek: 0 } });
  if (url === "/posts") return posts instanceof Error ? Promise.reject(posts) : Promise.resolve({ data: posts });
  return Promise.reject(new Error(`não esperado: ${url}`));
};

describe("tela Publicações", () => {
  it("carregando: mostra a forma da semana enquanto busca", async () => {
    api.get.mockImplementation((url) => (url === "/posts" ? new Promise(() => {}) : routes([])(url)));
    mount();
    expect(await screen.findByLabelText("Carregando as publicações")).toBeTruthy();
  });
  it("vazio: diz que não há nada na semana e oferece criar", async () => {
    api.get.mockImplementation(routes([]));
    mount();
    expect(await screen.findByText("Nenhuma publicação nesta semana")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Nova publicação/ }).length).toBeGreaterThan(0);
  });
  it("erro: diz que falhou e tenta de novo", async () => {
    api.get.mockImplementation(routes(new Error("rede")));
    mount();
    expect(await screen.findByText("Não foi possível carregar as publicações.")).toBeTruthy();
    api.get.mockImplementation(routes([]));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Nenhuma publicação nesta semana")).toBeTruthy();
  });
  it("com posts: cada um aparece com a situação; a lista mostra o erro de quem falhou", async () => {
    const today = new Date();
    today.setHours(23, 50, 0, 0);
    api.get.mockImplementation(routes([
      { id: 1, kind: "image", status: "scheduled", caption: "Vestibular aberto", scheduledAt: today.toISOString(), media: [], connectionName: "Instagram @escola" },
      { id: 2, kind: "reel", status: "failed", caption: "Aula aberta", scheduledAt: today.toISOString(), error: "O Instagram recusou o vídeo.", media: [] },
    ]));
    mount();
    expect(await screen.findByText(/Vestibular aberto/)).toBeTruthy();
    expect(screen.getAllByText("Agendado").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("tab", { name: "Lista" }));
    await waitFor(() => expect(screen.getByText("Instagram: O Instagram recusou o vídeo.")).toBeTruthy());
  });
  it("publicação desligada: avisa que agenda mas não publica; a administração liga depois de confirmar", async () => {
    api.get.mockImplementation(routes([]));
    api.put.mockResolvedValue({ data: { instagram: true } });
    mount();
    expect(await screen.findByText(/A publicação está desligada no Instagram/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver o que falta" }));
    fireEvent.click(screen.getByRole("button", { name: "Ligar a publicação no Instagram" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/posts/settings", { instagram: true }));
  });
  it("ligada: conta sem a permissão de publicar aparece no aviso", async () => {
    const on = { ...overview, isAdmin: false, publicUrlOk: true, publishing: { instagram: true, facebook: true, tiktok: true }, connections: [{ id: 7, name: "Instagram @escola", username: "@escola", canPublish: "missing" }] };
    api.get.mockImplementation((url) => (url === "/posts/overview" ? Promise.resolve({ data: on }) : routes([])(url)));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Ver o que falta" }));
    expect(await screen.findByText(/@escola não deu a permissão de publicar/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ligar a publicação/ })).toBeNull();
  });
  it("automação do post: escolhida no editor, vai junto ao salvar", async () => {
    api.get.mockImplementation((url) => (url === "/flows" ? Promise.resolve({ data: [{ id: 3, name: "Bolsa", status: "published" }] }) : routes([])(url)));
    api.post.mockResolvedValue({ data: { id: 9, kind: "image", status: "draft", media: [], automation: { keywords: "bolsa" } } });
    mount();
    fireEvent.click((await screen.findAllByRole("button", { name: /Nova publicação/ }))[0]);
    fireEvent.click(await screen.findByLabelText("Responder os comentários deste post"));
    fireEvent.change(screen.getByLabelText("Palavras no comentário"), { target: { value: "bolsa" } });
    fireEvent.change(screen.getByLabelText("Mensagem privada (direct)"), { target: { value: "Oi! Te mando o link." } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [url, body] = api.post.mock.calls[0];
    expect(url).toBe("/posts");
    expect(body.automation).toMatchObject({ enabled: true, keywords: "bolsa", dmText: "Oi! Te mando o link.", publicReplies: "" });
  });
});

describe("horário no fuso da empresa", () => {
  it("agenda e mostra a hora da empresa, não a do navegador", () => {
    setAppTz("America/Porto_Velho");
    const iso = fromLocalParts("2027-03-09", "18:30");
    expect(iso).toBe("2027-03-09T22:30:00.000Z");
    expect(toLocalParts(iso)).toEqual({ day: "2027-03-09", time: "18:30" });
    setAppTz("America/Sao_Paulo");
    expect(fromLocalParts("2027-03-09", "18:30")).toBe("2027-03-09T21:30:00.000Z");
  });
  it("coloca o post no dia da empresa perto da meia-noite", () => {
    setAppTz("America/Porto_Velho");
    const days = weekDays(weekStartOf(new Date(2027, 2, 9)));
    const { byDay } = groupByDay([{ id: 1, scheduledAt: "2027-03-10T02:30:00.000Z" }], days);
    expect(byDay["2027-03-09"].map((p) => p.id)).toEqual([1]);
  });
});
