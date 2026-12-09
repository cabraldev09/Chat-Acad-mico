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
import { confirmDialog } from "../components/ConfirmDialog";
import Posts from "../pages/Posts";
import { setAppTz } from "../utils/appTime";
import { monthGrid, monthLabel } from "../pages/Posts/calendar";
import { mediaRuleProblems } from "../pages/Posts/mediaRules";
import { duplicateForm, filterGroups, formOf, groupPosts, payloadOf, problemsOf } from "../pages/Posts/publication";

// Publicações, as melhorias da tela: conferência dos arquivos por rede, primeiro comentário só onde a Página deixa, opções do Instagram
// (mostrar no feed, texto alternativo, capa), duplicar, busca e filtro por polo, visão de mês, o post incerto e o sem id.
const IMG = { file: "1-foto.jpg", name: "foto.jpg", type: "image", url: "blob:foto", width: 1080, height: 1080 };
const TALL = { ...IMG, file: "3-alta.jpg", name: "alta.jpg", width: 1080, height: 1920 };
const VID = { file: "2-aula.mp4", name: "aula.mp4", type: "video", url: "blob:aula", width: 1080, height: 1920, durationSec: 30 };
const SOON = () => new Date(Date.now() + 3600000).toISOString();

describe("conferência dos arquivos antes de agendar", () => {
  it("diz qual arquivo não serve e por quê", () => {
    expect(mediaRuleProblems("instagram", "image", [TALL])[0]).toMatch(/proporção precisa ficar entre 4:5 e 1,91:1 \(este tem 1080 x 1920\)/);
    expect(mediaRuleProblems("instagram", "reel", [{ ...VID, durationSec: 2 }])[0]).toMatch(/de 3 s a 15 min/);
    expect(mediaRuleProblems("instagram", "image", [IMG])).toEqual([]);
  });
  it("aparece na lista do que falta, rede por rede", () => {
    const form = { caption: "x", media: [TALL], destinations: [{ network: "instagram", whatsappId: 7 }, { network: "facebook", whatsappId: 8 }] };
    const p = problemsOf(form, { scheduledAt: SOON() });
    expect(p.map((x) => x.network)).toEqual(["instagram"]);
    expect(p[0].text).toMatch(/^Instagram: o arquivo \(alta\.jpg\): a proporção/);
  });
  it("mídia mista (fotos e vídeo) explica que a Página não aceita junto", () => {
    const form = { caption: "x", media: [IMG, VID], destinations: [{ network: "facebook", whatsappId: 8 }] };
    expect(problemsOf(form, { scheduledAt: SOON() })[0].text).toMatch(/fotos e vídeo juntos/);
  });
});

describe("o corpo que vai ao servidor", () => {
  it("leva as medidas dos arquivos e as opções do Instagram", () => {
    const form = { caption: "x", media: [VID], shareToFeed: false, cover: { file: "9-capa.jpg", name: "capa.jpg" }, destinations: [{ network: "instagram", whatsappId: 7 }] };
    const body = payloadOf(form, { status: "scheduled", scheduledAt: SOON(), automation: null });
    expect(body.media).toEqual([{ file: "2-aula.mp4", name: "aula.mp4", width: 1080, height: 1920, durationSec: 30 }]);
    expect(body.destinations[0]).toMatchObject({ kind: "reel", options: { shareToFeed: false, coverFile: "9-capa.jpg" } });
    const img = payloadOf({ ...form, media: [IMG], altText: "Aluna na biblioteca" }, { status: "draft", scheduledAt: null, automation: null });
    expect(img.destinations[0].options).toEqual({ altText: "Aluna na biblioteca" });
  });
  it("a Página sem a permissão de comentar vai sem o primeiro comentário", () => {
    const form = { caption: "x", media: [IMG], firstComment: "Link na bio", destinations: [{ network: "instagram", whatsappId: 7 }, { network: "facebook", whatsappId: 8 }] };
    const body = payloadOf(form, { status: "draft", scheduledAt: null, automation: null, noComment: [8] });
    expect(body.destinations[0].firstComment).toBeUndefined();
    expect(body.destinations[1].firstComment).toBe("");
  });
  it("o formulário de edição traz de volta as opções do Instagram", () => {
    const f = formOf([{ id: 1, network: "instagram", kind: "reel", status: "draft", media: [VID], options: { shareToFeed: false, coverFile: "9-capa.jpg", altText: "" } }]);
    expect(f).toMatchObject({ shareToFeed: false, cover: { file: "9-capa.jpg" } });
  });
});

describe("duplicar, buscar e filtrar por polo", () => {
  it("duplicar copia o conteúdo, sem data, sem ids e com todas as redes livres", () => {
    const posts = [
      { id: 1, groupId: "g1", network: "instagram", whatsappId: 7, kind: "image", status: "published", caption: "Oi", scheduledAt: "2027-03-10T12:00:00Z", media: [IMG], options: { altText: "Foto" }, firstComment: "c", poloId: 3, connectionName: "@escola" },
    ];
    const f = duplicateForm(posts);
    expect(f.key).toBeNull();
    expect(f.scheduledAt).toBeNull();
    expect(f.destinations).toEqual([{ network: "instagram", whatsappId: 7, accountId: null, name: "@escola" }]);
    expect(f).toMatchObject({ caption: "Oi", firstComment: "c", poloId: 3, altText: "Foto" });
  });
  it("a busca olha a legenda e a conta; o polo filtra pelo polo da publicação", () => {
    const groups = groupPosts([
      { id: 1, network: "instagram", status: "scheduled", caption: "Vestibular de verão", poloId: 3, connectionName: "@escola" },
      { id: 2, network: "facebook", status: "scheduled", caption: "Matrícula aberta", poloId: 4, connectionName: "Escola Centro" },
    ]);
    expect(filterGroups(groups, { q: "vestibular" }).map((g) => g.key)).toEqual(["1"]);
    expect(filterGroups(groups, { q: "centro" }).map((g) => g.key)).toEqual(["2"]);
    expect(filterGroups(groups, { poloId: "4" }).map((g) => g.key)).toEqual(["2"]);
  });
});

describe("visão de mês", () => {
  it("a grade começa na segunda e cobre o mês inteiro, em semanas completas", () => {
    const g = monthGrid(new Date(2027, 2, 15));
    expect(g.start.getDay()).toBe(1);
    expect(g.start.getDate()).toBe(1);
    expect(g.days.length % 7).toBe(0);
    expect(g.days[g.days.length - 1] >= new Date(2027, 2, 31)).toBe(true);
    expect(monthLabel(new Date(2027, 2, 15))).toBe("março de 2027");
  });
});

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const OVERVIEW = {
  isAdmin: true, loaded: true, publishing: { instagram: true, facebook: true, tiktok: true }, publicUrlOk: true,
  connections: [
    { id: 7, network: "instagram", name: "Instagram Escola", username: "@escola", status: "CONNECTED", canPublish: "ok" },
    { id: 8, network: "facebook", name: "Escola Centro", username: "Escola Centro", status: "CONNECTED", canPublish: "ok", canComment: "missing" },
  ],
  accounts: [], polos: [{ id: 3, name: "Polo Centro" }, { id: 4, name: "Polo Norte" }],
};
let state;
const mount = () => render(<ThemeProvider theme={theme}><MemoryRouter initialEntries={["/publicacoes"]}><Posts /></MemoryRouter></ThemeProvider>);
beforeEach(() => {
  setAppTz("America/Sao_Paulo");
  state = { posts: [], pages: null };
  api.get.mockImplementation((url, cfg) => {
    if (url === "/posts/overview") return Promise.resolve({ data: OVERVIEW });
    if (url === "/posts/summary") return Promise.resolve({ data: { scheduled: 0, failed: 0, draft: 0, publishedWeek: 0 } });
    if (url === "/posts") {
      if (state.pages) return Promise.resolve({ data: state.pages[(cfg.params.page || 1) - 1] });
      return Promise.resolve({ data: state.posts });
    }
    if (url === "/flows") return Promise.resolve({ data: [] });
    return Promise.reject(new Error(`não esperado: ${url}`));
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const today = () => { const at = new Date(); at.setHours(23, 50, 0, 0); return at.toISOString(); };

describe("tela Publicações: melhorias", () => {
  it("lê todas as páginas da lista (sem corte)", async () => {
    state.pages = [
      { posts: [{ id: 1, network: "instagram", kind: "image", status: "scheduled", caption: "Primeira página", scheduledAt: today(), media: [] }], page: 1, hasMore: true },
      { posts: [{ id: 2, network: "instagram", kind: "image", status: "scheduled", caption: "Segunda página", scheduledAt: today(), media: [] }], page: 2, hasMore: false },
    ];
    mount();
    expect(await screen.findByText("Segunda página")).toBeTruthy();
    expect(screen.getByText("Primeira página")).toBeTruthy();
    expect(api.get.mock.calls.filter((c) => c[0] === "/posts").map((c) => c[1].params.page)).toEqual([1, 2]);
  });

  it("post incerto: avisa e pede confirmação antes de tentar de novo", async () => {
    state.posts = [{ id: 1, network: "instagram", kind: "image", status: "failed", uncertain: true, caption: "Talvez saiu", scheduledAt: today(), media: [], error: "O Instagram não respondeu" }];
    api.post.mockResolvedValue({ data: {} });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Talvez saiu/ }));
    const nets = await screen.findByRole("list", { name: "Situação em cada rede" });
    expect(within(nets).getByText(/pode ter sido publicada/)).toBeTruthy();
    fireEvent.click(within(nets).getByRole("button", { name: "Tentar de novo no Instagram" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/posts/1/retry", { confirm: true }));
    expect(confirmDialog).toHaveBeenCalled();
  });

  it("publicado sem o id: os detalhes dizem para conferir na rede", async () => {
    state.posts = [{ id: 1, network: "facebook", kind: "image", status: "published", missingId: true, caption: "Sem link", scheduledAt: today(), publishedAt: today(), media: [] }];
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Sem link/ }));
    expect(await screen.findByText(/não devolveu o id do post/)).toBeTruthy();
  });

  it("duplicar abre o editor com o conteúdo e sem data", async () => {
    state.posts = [{ id: 1, network: "instagram", whatsappId: 7, kind: "image", status: "published", caption: "Para repetir", scheduledAt: today(), publishedAt: today(), media: [IMG], options: {}, connectionName: "@escola" }];
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Para repetir/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Duplicar" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova publicação" });
    expect(within(dialog).getByLabelText("Legenda").value).toBe("Para repetir");
    expect(within(dialog).getByLabelText("Dia").value).toBe("");
    expect(within(dialog).getByRole("checkbox", { name: "Instagram: @escola" }).getAttribute("aria-checked")).toBe("true");
  });

  it("busca e filtro por polo", async () => {
    state.posts = [
      { id: 1, network: "instagram", kind: "image", status: "scheduled", caption: "Vestibular", poloId: 3, scheduledAt: today(), media: [] },
      { id: 2, network: "instagram", kind: "image", status: "scheduled", caption: "Matrícula", poloId: 4, scheduledAt: today(), media: [] },
    ];
    mount();
    expect(await screen.findByText("Vestibular")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar nas publicações"), { target: { value: "matr" } });
    await waitFor(() => expect(screen.queryByText("Vestibular")).toBeNull());
    expect(screen.getByText("Matrícula")).toBeTruthy();
  });

  it("visão de mês: mostra o mês e lê o mês inteiro", async () => {
    mount();
    fireEvent.click(await screen.findByRole("tab", { name: "Mês" }));
    await waitFor(() => {
      const last = api.get.mock.calls.filter((c) => c[0] === "/posts").pop();
      const days = (new Date(last[1].params.to) - new Date(last[1].params.from)) / 86400000;
      expect(days).toBeGreaterThanOrEqual(28);
    });
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeTruthy();
  });

  it("editor: Reels mostra a opção de aparecer no feed; a Página sem permissão não recebe o primeiro comentário", async () => {
    mount();
    fireEvent.click((await screen.findAllByRole("button", { name: /Nova publicação/ }))[0]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Facebook: Escola Centro" }));
    // só a Página sem permissão: o campo some
    expect(within(dialog).queryByLabelText(/Primeiro comentário/)).toBeNull();
    expect(within(dialog).getByText(/não deu a permissão de comentar/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Facebook: Escola Centro" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Instagram: @escola" }));
    api.post.mockResolvedValueOnce({ data: { filename: "2-aula.mp4", originalname: "aula.mp4" } });
    window.URL.createObjectURL = vi.fn(() => "blob:aula");
    fireEvent.change(dialog.querySelector("input[type=file]"), { target: { files: [new File(["x"], "aula.mp4", { type: "video/mp4" })] } });
    expect(await within(dialog).findByLabelText("Mostrar também no feed")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /Escolher a capa/ })).toBeTruthy();
  });
});
