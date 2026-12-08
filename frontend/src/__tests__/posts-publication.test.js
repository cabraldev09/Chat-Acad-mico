import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));

import api from "../services/api";
import Posts from "../pages/Posts";
import { setAppTz } from "../utils/appTime";
import { fromLocalParts } from "../pages/Posts/calendar";
import { filterGroups, formOf, groupPosts, kindFor, noticeItems, payloadOf, problemsOf, routeMissing, strictestLimit } from "../pages/Posts/publication";

const IMG = { file: "1-foto.jpg", name: "foto.jpg", type: "image", url: "blob:foto" };
const VID = { file: "2-aula.mp4", name: "aula.mp4", type: "video", url: "blob:aula" };

describe("publicação para várias redes: as regras", () => {
  it("o tipo de cada rede sai dos arquivos", () => {
    expect(kindFor("instagram", [IMG])).toBe("image");
    expect(kindFor("instagram", [VID])).toBe("reel");
    expect(kindFor("instagram", [IMG, IMG])).toBe("carousel");
    expect(kindFor("instagram", [IMG], { story: true })).toBe("story");
    expect(kindFor("instagram", [])).toBeNull();
    expect(kindFor("facebook", [])).toBe("text");
    expect(kindFor("facebook", [IMG, IMG])).toBe("image");
    expect(kindFor("facebook", [VID])).toBe("video");
    expect(kindFor("facebook", [IMG, VID])).toBeNull();
    expect(kindFor("tiktok", [VID])).toBe("video");
    expect(kindFor("tiktok", [IMG])).toBeNull();
  });
  it("o Instagram sem imagem nem vídeo é apontado; a Página só com texto, não", () => {
    const form = { caption: "Vestibular", media: [], destinations: [{ network: "instagram", whatsappId: 7 }, { network: "facebook", whatsappId: 8 }] };
    const p = problemsOf(form, { scheduledAt: new Date(Date.now() + 3600000).toISOString() });
    expect(p.map((x) => x.network)).toEqual(["instagram"]);
    expect(p[0].text).toMatch(/Instagram precisa de uma imagem ou de um vídeo/);
  });
  it("o contador usa o limite da rede mais rígida entre as que usam a legenda comum", () => {
    expect(strictestLimit(["facebook"])).toEqual({ network: "facebook", max: 63206 });
    expect(strictestLimit(["facebook", "instagram"])).toEqual({ network: "instagram", max: 2200 });
    // o Instagram com legenda própria sai da conta da legenda comum
    expect(strictestLimit(["facebook", "instagram"], { custom: { instagram: { on: true } } })).toEqual({ network: "facebook", max: 63206 });
  });
  it("o corpo leva um destino por conta, com a legenda própria só onde foi personalizada", () => {
    const form = { caption: "Comum", custom: { facebook: { on: true, caption: "Da Página" } }, media: [IMG], link: "", tiktok: {}, destinations: [{ network: "instagram", whatsappId: 7 }, { network: "facebook", whatsappId: 8 }, { id: 3, network: "facebook", whatsappId: 9, locked: true }] };
    const body = payloadOf(form, { status: "scheduled", scheduledAt: "2027-03-09T21:30:00.000Z", automation: null });
    expect(body.destinations).toEqual([
      { network: "instagram", whatsappId: 7, kind: "image", options: {} },
      { network: "facebook", whatsappId: 8, kind: "image", caption: "Da Página", options: {} },
    ]);
    expect(body.media).toEqual([{ file: "1-foto.jpg", name: "foto.jpg" }]);
  });
  it("os posts de uma publicação viram um cartão, com a pior situação e o filtro por rede e situação", () => {
    const posts = [
      { id: 1, groupId: "g", network: "instagram", status: "failed", caption: "A", scheduledAt: "2027-03-09T21:30:00Z" },
      { id: 2, groupId: "g", network: "facebook", status: "published", caption: "A", scheduledAt: "2027-03-09T21:30:00Z", publishedAt: "2027-03-09T21:31:00Z" },
      { id: 3, network: "tiktok", status: "draft", caption: "B" },
    ];
    const groups = groupPosts(posts);
    expect(groups.map((g) => [g.key, g.status, g.posts.length])).toEqual([["g", "failed", 2], ["3", "draft", 1]]);
    expect(filterGroups(groups, { network: "facebook" }).map((g) => g.key)).toEqual(["g"]);
    expect(filterGroups(groups, { status: "draft" }).map((g) => g.key)).toEqual(["3"]);
    // a edição: a legenda comum é a que mais se repete; o que já saiu fica travado
    const f = formOf(groups[0].posts);
    expect(f.key).toBe("g");
    expect(f.destinations.map((d) => d.locked)).toEqual([false, true]);
  });
  it("o aviso único junta o que falta em cada rede", () => {
    const items = noticeItems({ publishing: { instagram: false, facebook: true, tiktok: false }, connections: [{ id: 8, network: "facebook", name: "Escola", canPublish: "missing" }] });
    expect(items.map((i) => [i.network, i.kind])).toEqual([["instagram", "off"], ["tiktok", "off"], ["facebook", "missing"]]);
    expect(noticeItems({ publishing: { instagram: true, facebook: true, tiktok: true }, connections: [] })).toEqual([]);
  });
  it("a rota que não existe na API (404 sem código) é diferente do 404 de um post", () => {
    expect(routeMissing({ response: { status: 404, data: "<pre>Cannot GET /posts</pre>" } })).toBe(true);
    expect(routeMissing({ response: { status: 404, data: { error: "ERR_NOT_FOUND" } } })).toBe(false);
    expect(routeMissing({ response: { status: 500, data: "" } })).toBe(false);
  });
});

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const OVERVIEW = {
  isAdmin: true, publicUrlOk: true, polos: [],
  publishing: { instagram: false, facebook: false, tiktok: false },
  connections: [{ id: 7, network: "instagram", name: "Instagram Escola", username: "@escola", status: "CONNECTED", canPublish: "ok" }, { id: 8, network: "facebook", name: "Escola Centro", username: "Escola Centro", status: "CONNECTED", canPublish: "ok" }],
  accounts: [],
};
let state;
const mount = () => render(
  <ThemeProvider theme={theme}>
    <MemoryRouter initialEntries={["/publicacoes"]}><Posts /></MemoryRouter>
  </ThemeProvider>
);
beforeEach(() => {
  setAppTz("America/Sao_Paulo");
  state = { posts: [], summary: { scheduled: 3, failed: 1, draft: 2, publishedWeek: 5 }, overview: OVERVIEW, tiktok: { configured: false, enabled: false, audited: false, canConfigure: true, accounts: [] } };
  api.get.mockImplementation((url) => {
    if (url === "/posts/overview") return Promise.resolve({ data: state.overview });
    if (url === "/posts/summary") return Promise.resolve({ data: state.summary });
    if (url === "/posts") return Promise.resolve({ data: state.posts });
    if (url === "/posts/tiktok/accounts") return Promise.resolve({ data: state.tiktok });
    if (url === "/posts/tiktok/app") return Promise.resolve({ data: { clientKey: "", clientSecret: "", configured: false, uploadMode: "file", redirectUri: "https://api.escola.test/oauth/tiktok/callback", scopes: [], publicUrlIsHttps: true } });
    if (url === "/flows") return Promise.resolve({ data: [] });
    return Promise.reject(new Error(`não esperado: ${url}`));
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("tela Publicações", () => {
  it("o alto da tela: os números do resumo e o vazio da semana com Nova publicação", async () => {
    mount();
    const stats = await screen.findByLabelText("Resumo das publicações");
    await waitFor(() => expect(within(stats).getByText("Agendadas").closest("button").textContent).toMatch(/3/));
    expect(within(stats).getByText("Publicadas na semana").closest("button").textContent).toMatch(/5/);
    expect(within(stats).getByText("Com falha").closest("button").textContent).toMatch(/1/);
    expect(within(stats).getByText("Rascunhos").closest("button").textContent).toMatch(/2/);
    expect(await screen.findByText("Nenhuma publicação nesta semana")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Nova publicação/ }).length).toBe(2);
  });

  it("o aviso de publicação desligada é um só, com as três redes, e some ao fechar", async () => {
    mount();
    expect(await screen.findByText(/A publicação está desligada nas três redes/)).toBeTruthy();
    expect(screen.getAllByRole("status").filter((n) => /desligada/.test(n.textContent))).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Fechar o aviso" }));
    expect(screen.queryByText(/A publicação está desligada/)).toBeNull();
  });

  it("uma publicação em duas redes: um cartão com o símbolo de cada rede; os detalhes mostram cada rede com a sua situação", async () => {
    const at = new Date();
    at.setHours(23, 50, 0, 0);
    state.posts = [
      { id: 1, groupId: "g1", network: "instagram", kind: "image", status: "failed", caption: "Vestibular aberto", scheduledAt: at.toISOString(), error: "O Instagram recusou a imagem.", media: [], connectionName: "@escola" },
      { id: 2, groupId: "g1", network: "facebook", kind: "image", status: "published", caption: "Vestibular aberto", scheduledAt: at.toISOString(), publishedAt: at.toISOString(), media: [], connectionName: "Escola Centro", permalink: "https://facebook.test/p/2" },
    ];
    api.post.mockResolvedValue({ data: {} });
    mount();
    const cards = await screen.findAllByRole("button", { name: /Instagram Falhou, Facebook Publicado: Vestibular aberto/ });
    expect(cards).toHaveLength(1);
    fireEvent.click(cards[0]);
    const nets = await screen.findByRole("list", { name: "Situação em cada rede" });
    expect(within(nets).getByText("O Instagram recusou a imagem.")).toBeTruthy();
    fireEvent.click(within(nets).getByRole("button", { name: "Tentar de novo no Instagram" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/posts/1/retry"));
    expect(within(nets).getByText("Abrir no Facebook")).toBeTruthy();
  });

  it("o filtro por rede esconde as publicações das outras redes", async () => {
    const at = new Date();
    at.setHours(23, 50, 0, 0);
    state.posts = [{ id: 5, network: "instagram", kind: "image", status: "scheduled", caption: "Só no Instagram", scheduledAt: at.toISOString(), media: [] }];
    mount();
    expect(await screen.findByText("Só no Instagram")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Só TikTok" }));
    expect(await screen.findByText("Nenhuma publicação com estes filtros")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar os filtros" }));
    expect(await screen.findByText("Só no Instagram")).toBeTruthy();
  });

  it("Contas: o TikTok sem app mostra o cadastro, nunca o erro", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Contas" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("@escola")).toBeTruthy();
    expect(within(dialog).getAllByText("Pode publicar").length).toBe(2);
    expect(await within(dialog).findByLabelText("Client key")).toBeTruthy();
    expect(within(dialog).queryByText(/Não foi possível carregar as contas do TikTok/)).toBeNull();
  });
});

describe("editor: várias redes", () => {
  const openEditor = async () => {
    mount();
    fireEvent.click((await screen.findAllByRole("button", { name: /Nova publicação/ }))[0]);
    return screen.findByRole("dialog");
  };

  it("escolhe Instagram e Página juntos; a prévia tem uma aba por rede e o agendamento cria um destino por conta", async () => {
    api.post.mockImplementation((url) => (url === "/uploads"
      ? Promise.resolve({ data: { filename: "1-foto.jpg", originalname: "foto.jpg" } })
      : Promise.resolve({ data: { groupId: "g9", posts: [{ id: 1, scheduledAt: null }, { id: 2, scheduledAt: null }] } })));
    window.URL.createObjectURL = vi.fn(() => "blob:foto");
    const dialog = await openEditor();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Instagram: @escola" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Facebook: Escola Centro" }));
    expect(within(dialog).getByRole("checkbox", { name: "Instagram: @escola" }).getAttribute("aria-checked")).toBe("true");
    // as abas da prévia
    expect(within(dialog).getByRole("tab", { name: "Instagram" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Facebook" }));
    expect(await within(dialog).findByTestId("preview-facebook")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Instagram" }));
    expect(await within(dialog).findByTestId("preview-instagram")).toBeTruthy();

    // sem arquivo, o Instagram não pode ser agendado e a tela diz por quê
    expect(within(dialog).getByText(/O Instagram precisa de uma imagem ou de um vídeo/, { selector: "li" })).toBeTruthy();
    const file = new File(["x"], "foto.jpg", { type: "image/jpeg" });
    fireEvent.change(dialog.querySelector("input[type=file]"), { target: { files: [file] } });
    await waitFor(() => expect(within(dialog).queryByText(/O Instagram precisa de uma imagem/, { selector: "li" })).toBeNull());

    fireEvent.change(within(dialog).getByLabelText("Legenda (comum às redes)"), { target: { value: "Vestibular aberto" } });
    fireEvent.click(within(dialog).getByLabelText("Personalizar para o Facebook"));
    fireEvent.change(within(dialog).getByLabelText("Legenda do Facebook"), { target: { value: "Na Página, com mais detalhes" } });
    const tomorrow = new Date(Date.now() + 2 * 86400000);
    const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
    fireEvent.change(within(dialog).getByLabelText("Dia"), { target: { value: day } });
    fireEvent.change(within(dialog).getByLabelText("Hora"), { target: { value: "18:30" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Agendar em 2 redes" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/posts", expect.anything()));
    const body = api.post.mock.calls.find((c) => c[0] === "/posts")[1];
    expect(body).toMatchObject({ status: "scheduled", caption: "Vestibular aberto", scheduledAt: fromLocalParts(day, "18:30"), media: [{ file: "1-foto.jpg", name: "foto.jpg" }] });
    expect(body.destinations).toEqual([
      { network: "instagram", whatsappId: 7, kind: "image", options: {} },
      { network: "facebook", whatsappId: 8, kind: "image", caption: "Na Página, com mais detalhes", options: {} },
    ]);
  });

  it("o contador da legenda usa a rede mais rígida das escolhidas", async () => {
    const dialog = await openEditor();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Facebook: Escola Centro" }));
    expect(within(dialog).getByTestId("caption-counter").textContent).toMatch(/0 de 63\.206/);
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Instagram: @escola" }));
    expect(within(dialog).getByTestId("caption-counter").textContent).toMatch(/0 de 2\.200 \(limite do Instagram\)/);
  });

  it("editar uma publicação manda o grupo inteiro; a rede que já saiu fica de fora", async () => {
    const at = new Date();
    at.setHours(23, 50, 0, 0);
    state.posts = [
      { id: 1, groupId: "g1", network: "instagram", whatsappId: 7, kind: "image", status: "draft", caption: "Oi", scheduledAt: null, media: [IMG], options: {}, connectionName: "@escola" },
      { id: 2, groupId: "g1", network: "facebook", whatsappId: 8, kind: "image", status: "published", caption: "Oi", scheduledAt: at.toISOString(), publishedAt: at.toISOString(), media: [IMG], options: {}, connectionName: "Escola Centro" },
    ];
    api.put.mockResolvedValue({ data: { groupId: "g1", posts: state.posts } });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Instagram Rascunho, Facebook Publicado/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar publicação" });
    expect(within(dialog).getByRole("checkbox", { name: /Facebook: Escola Centro, já publicado/ }).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar rascunho" }));
    await waitFor(() => expect(api.put).toHaveBeenCalled());
    const [url, body] = api.put.mock.calls[0];
    expect(url).toBe("/posts/groups/g1");
    expect(body.destinations).toEqual([{ id: 1, network: "instagram", whatsappId: 7, kind: "image", options: {} }]);
  });
});
