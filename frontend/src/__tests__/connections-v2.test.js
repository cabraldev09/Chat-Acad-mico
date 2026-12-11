import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("qrcode.react", () => ({ default: ({ value }) => <div data-testid="qr-code">{String(value).length}</div> }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));
// os diálogos de sempre (opções avançadas, histórico, Instagram) são de outra tela: aqui só importa que existam
vi.mock("../components/WhatsAppModal", () => ({ default: () => null }));
vi.mock("../components/HistoryChoiceDialog", () => ({ default: () => null, historyChoiceText: () => "só mensagens novas" }));
vi.mock("../components/InstagramHealth", () => ({ default: () => null }));
vi.mock("../components/InstagramModeration", () => ({ default: () => null }));
vi.mock("../pages/Connections/InstagramDialog", () => ({ default: () => null }));
vi.mock("../pages/Connections/MyNumberDialog", () => ({ default: () => null }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: vi.fn() }));

import api from "../services/api";
import { fetchAllUsersPage } from "../utils/fetchAllUsers";
import { confirmDialog } from "../components/ConfirmDialog";
import { AuthContext } from "../context/Auth/AuthContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import ConnectionsV2 from "../pages/Connections/v2/ConnectionsV2";
import { CATEGORIES, PROVIDERS, buildCreatePayload, healthOf, makeVerifyToken, providersOf, searchProviders, statusOf, suggestName } from "../pages/Connections/v2/catalog";
import { resolveUiV2 } from "../hooks/useUiV2";

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  // /polos: a coordenação (id 3) e Ana estão no polo 1; Beto, no polo 2
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/settings" ? [] : url === "/polos" ? [{ id: 1, members: [{ userId: 3 }, { userId: 7 }] }, { id: 2, members: [{ userId: 8 }] }] : {} }));
  fetchAllUsersPage.mockResolvedValue({ data: { users: [{ id: 7, name: "Ana Exemplo", role: "consultor" }, { id: 8, name: "Beto Outro Polo", role: "consultor" }, { id: 1, name: "Dona", profile: "admin" }] } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

// dados fictícios
const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const ADMIN = { id: 1, profile: "admin", role: "admin" };
const CONSULTOR = { id: 7, profile: "user", role: "consultor" };
const WA = { id: 11, name: "WhatsApp oficial Centro", channel: "whatsapp_cloud", status: "CONNECTED", updatedAt: "2027-03-10T12:00:00.000Z", statusNote: "" };
const QR = { id: 12, name: "WhatsApp Ana", channel: "whatsapp", status: "qrcode", updatedAt: "2027-03-10T12:00:00.000Z", owner: { id: 7, name: "Ana Exemplo" }, ownerId: 7 };
const TG = { id: 13, name: "Telegram Escola", channel: "telegram", status: "DISCONNECTED", updatedAt: "2027-03-10T12:00:00.000Z" };

const mount = (user, whatsApps, loading = false, extra = {}) => render(
  <ThemeProvider theme={theme}><AuthContext.Provider value={{ user }}><WhatsAppsContext.Provider value={{ whatsApps, loading, ...extra }}><MemoryRouter><ConnectionsV2 /></MemoryRouter></WhatsAppsContext.Provider></AuthContext.Provider></ThemeProvider>
);

// o clique contado: cada toque numa tela nossa conta 1 (digitar não conta; sites de terceiros ficam de fora)
const clicker = () => { const c = { n: 0 }; c.click = (el) => { c.n += 1; fireEvent.click(el); }; return c; };
const type = (el, value) => fireEvent.change(el, { target: { value } });
const openModal = async (c) => { c.click(screen.getByRole("button", { name: "Conectar canal" })); await screen.findByRole("dialog"); };
const dialog = () => within(screen.getByRole("dialog"));
// o cartão de um provedor, dentro da lista de canais (a categoria tem o mesmo nome e fica de fora)
const provider = (name) => within(dialog().getByRole("list", { name: "Canais" })).getByRole("button", { name });

describe("catálogo e ajudantes (sem tela)", () => {
  it("só tem canais que o sistema realmente tem, nas categorias certas", () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual(["whatsapp", "instagram", "messenger", "telegram", "webchat"]);
    expect(Object.values(PROVIDERS).map((p) => p.channel).sort()).toEqual(["instagram", "messenger", "telegram", "webchat", "whatsapp", "whatsapp_cloud"]);
    expect(providersOf("whatsapp").map((p) => p.id)).toEqual(["whatsapp_cloud", "whatsapp"]);
    const text = JSON.stringify(PROVIDERS).toLowerCase();
    for (const missing of ["api universal", "rest", "em breve", "datacrazy"]) expect(text).not.toContain(missing);
  });

  it("a busca acha sem acento nem maiúscula e some o que não casa", () => {
    expect(searchProviders("QR").map((p) => p.id)).toContain("whatsapp");
    expect(searchProviders("facebook").map((p) => p.id)).toEqual(["messenger"]);
    expect(searchProviders("TELEGRAM").map((p) => p.id)).toEqual(["telegram"]);
    expect(searchProviders("zzz")).toEqual([]);
    expect(searchProviders("").length).toBe(Object.keys(PROVIDERS).length);
  });

  it("o estado sempre tem texto, o resumo conta cada situação e o nome sugerido é único", () => {
    for (const s of ["CONNECTED", "qrcode", "OPENING", "PAIRING", "TIMEOUT", "DISCONNECTED", "outro"]) expect(statusOf({ status: s }).text.length).toBeGreaterThan(3);
    expect(healthOf([WA, QR, TG, { status: "CONNECTED", statusNote: "qualidade baixa" }])).toEqual({ total: 4, connected: 2, connecting: 1, problem: 1, warned: 1 });
    expect(suggestName("WhatsApp", [{ name: "whatsapp" }, { name: "WhatsApp 2" }])).toBe("WhatsApp 3");
    expect(suggestName("Telegram", [])).toBe("Telegram");
  });

  it("o corpo da criação leva o segredo só na configuração, e o token de verificação é aleatório e único", () => {
    const body = buildCreatePayload(PROVIDERS.messenger, { accessToken: "EAAFICTICIO", appSecret: "segredo-ficticio" }, { name: "Messenger", verifyToken: "abc" });
    expect(Object.keys(body).sort()).toEqual(["channel", "config", "isDefault", "name", "queueIds"]);
    expect(JSON.parse(body.config)).toEqual({ accessToken: "EAAFICTICIO", appSecret: "segredo-ficticio", verifyToken: "abc" });
    expect(JSON.stringify({ ...body, config: undefined })).not.toContain("EAAFICTICIO");
    expect(buildCreatePayload(PROVIDERS.whatsapp, {}, { name: "WhatsApp" })).toEqual({ name: "WhatsApp", channel: "whatsapp", isDefault: false, queueIds: [] });
    const a = makeVerifyToken(); const b = makeVerifyToken();
    expect(a).toMatch(/^[0-9a-f]{48}$/); expect(a).not.toBe(b);
  });

  it("a chave: desligada por padrão; ligada pela empresa ou por ui_v2; o administrador pré-visualiza", () => {
    expect(resolveUiV2({ flags: null, screen: "conexoes" })).toBe(false);
    expect(resolveUiV2({ flags: { conexoes: false }, screen: "conexoes" })).toBe(false);
    expect(resolveUiV2({ flags: { conexoes: true }, screen: "conexoes" })).toBe(true);
    expect(resolveUiV2({ flags: { all: true }, screen: "conexoes" })).toBe(true);
    expect(resolveUiV2({ flags: {}, screen: "conexoes", admin: true, preview: "conexoes" })).toBe(true);
    expect(resolveUiV2({ flags: { conexoes: true }, screen: "conexoes", admin: false, preview: "off" })).toBe(true);
  });
});

describe("a tela: estados, saúde e permissões", () => {
  it("carregando: esqueleto; vazio: texto e ação; lista: estado em texto e resumo de saúde", async () => {
    mount(ADMIN, [], true);
    expect(screen.getByLabelText("Carregando os canais").getAttribute("aria-busy")).toBe("true");
    cleanup();
    mount(ADMIN, []);
    expect(screen.getByTestId("cx-empty").textContent).toContain("Nenhum canal conectado");
    expect(within(screen.getByTestId("cx-empty")).getByRole("button", { name: "Conectar canal" })).toBeTruthy();
    cleanup();
    mount(ADMIN, [WA, QR, TG]);
    const group = screen.getByRole("group", { name: "Resumo dos canais" });
    expect(group.textContent).toContain("3canais");
    expect(group.textContent).toContain("1conectado");
    expect(group.textContent).toContain("1com problema");
    expect(within(screen.getByTestId("cx-row-11")).getByText("Conectado")).toBeTruthy();
    expect(within(screen.getByTestId("cx-row-12")).getByText("Aguardando a leitura do QR Code")).toBeTruthy();
    expect(within(screen.getByTestId("cx-row-13")).getByText("Desconectado")).toBeTruthy();
    expect(within(screen.getByTestId("cx-row-13")).getByText(/Use Reiniciar/)).toBeTruthy();
  });

  it("quem não é da gestão vê só o próprio número, sem o botão de conectar canal, e o cartão de conectar o seu", async () => {
    mount(CONSULTOR, [WA, QR]);
    expect(screen.queryByRole("button", { name: "Conectar canal" })).toBeNull();
    expect(screen.queryByTestId("cx-row-11")).toBeNull();
    expect(screen.getByTestId("cx-row-12")).toBeTruthy();
    cleanup();
    api.post.mockResolvedValue({ data: { id: 40, name: "WhatsApp de Ana" } });
    mount(CONSULTOR, []);
    fireEvent.click(screen.getByRole("button", { name: "Conectar meu WhatsApp" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/whatsapp/mine"));
  });
});

describe("o modal: passos medidos (clique contado)", () => {
  it("WhatsApp por QR: 3 cliques e 0 campos; o QR aparece na mesma janela", async () => {
    api.post.mockResolvedValue({ data: { id: 50, name: "WhatsApp", channel: "whatsapp" } });
    api.get.mockResolvedValue({ data: { id: 50, qrcode: "2@fictício-qr", status: "qrcode" } });
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);                                          // 1
    c.click(provider(/WhatsApp por QR Code/)); // 2
    expect(dialog().getByLabelText("Nome do canal").value).toBe("WhatsApp");      // nome sugerido: nada a digitar
    c.click(dialog().getByRole("button", { name: "Conectar" }));  // 3
    await dialog().findByTestId("cx-qr");
    await dialog().findByTestId("qr-code");
    expect(api.post).toHaveBeenCalledWith("/whatsapp", { name: "WhatsApp", channel: "whatsapp", isDefault: false, queueIds: [] });
    expect(c.n).toBe(3);
    expect(screen.getAllByRole("dialog")).toHaveLength(1); // nenhuma segunda janela
  });

  it("Telegram: 4 cliques e 1 campo; confere o token, usa o nome do bot e o canal nasce", async () => {
    api.post.mockImplementation((url) => (url === "/channels/verify" ? Promise.resolve({ data: { ok: true, name: "Bot da Escola" } }) : Promise.resolve({ data: { id: 51, name: "Bot da Escola", channel: "telegram" } })));
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);                                                          // 1
    c.click(dialog().getByRole("button", { name: /^Telegram/ }));                // 2
    c.click(provider(/Telegram \(bot\)/));       // 3
    type(dialog().getByLabelText("Token do bot"), "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAA");
    c.click(dialog().getByRole("button", { name: "Conectar" }));                 // 4
    await dialog().findByText(/Bot da Escola/);
    expect(api.post).toHaveBeenCalledWith("/channels/verify", { type: "telegram", config: { botToken: "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAA" } });
    const created = api.post.mock.calls.find((x) => x[0] === "/whatsapp")[1];
    expect(created.name).toBe("Bot da Escola");
    expect(c.n).toBe(4);
  });

  it("Telegram com token inválido: diz a causa em português e NÃO salva", async () => {
    api.post.mockResolvedValue({ data: { ok: false, reason: "O Telegram não reconheceu este token. Confira com o @BotFather." } });
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    c.click(dialog().getByRole("button", { name: /^Telegram/ }));
    c.click(provider(/Telegram \(bot\)/));
    type(dialog().getByLabelText("Token do bot"), "123456789:BBBBBBBBBBBBBBBBBBBBBBBBBBBB");
    c.click(dialog().getByRole("button", { name: "Conectar" }));
    await dialog().findByRole("alert");
    expect(dialog().getByRole("alert").textContent).toContain("@BotFather");
    expect(api.post.mock.calls.some((x) => x[0] === "/whatsapp")).toBe(false);
  });

  it("chat do site: 4 cliques e 0 campos; o código aparece na janela final, sem reabrir Editar", async () => {
    api.post.mockResolvedValue({ data: { id: 52, name: "Chat do site", channel: "webchat" } });
    api.get.mockResolvedValue({ data: { token: "tok1", snippet: "<script src=\"https://exemplo.test/webchat/widget.js?token=tok1\" async></script>", demoUrl: "https://exemplo.test/webchat/tok1/demo" } });
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    c.click(dialog().getByRole("button", { name: /^Chat do site/ }));
    c.click(provider(/Chat do site/));
    c.click(dialog().getByRole("button", { name: "Conectar" }));
    await waitFor(() => expect(dialog().getByText(/widget\.js\?token=tok1/)).toBeTruthy());
    expect(dialog().getByRole("button", { name: "Copiar Código para colar no seu site" })).toBeTruthy();
    expect(c.n).toBe(4);
  });

  it("Instagram: 4 cliques e sem trocar de página (janelinha); a volta chega por mensagem", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/channels/instagram/status" ? { configured: true } : { url: "https://instagram.exemplo.test/login" } }));
    // uma janela de verdade (a de um quadro) faz o papel da janelinha: a mensagem precisa vir dela
    const frame = document.body.appendChild(document.createElement("iframe"));
    const popup = frame.contentWindow;
    const openSpy = vi.spyOn(window, "open").mockReturnValue(popup);
    const before = window.location.href;
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    c.click(dialog().getByRole("button", { name: /^Instagram/ }));
    c.click(provider(/Instagram/));
    c.click(await dialog().findByRole("button", { name: "Entrar com o Instagram" }));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith("https://instagram.exemplo.test/login", "cx-instagram-login", expect.any(String)));
    expect(window.location.href).toBe(before);
    expect(c.n).toBe(4);
    const reply = (source, origin = window.location.origin) => window.dispatchEvent(new MessageEvent("message", { origin, source, data: { source: "cx-instagram", result: "ok" } }));
    reply(null); reply(window); reply(popup, "https://outro.exemplo.test");           // outra janela ou outra origem não valem
    expect(dialog().queryByText(/Instagram conectado/)).toBeNull();
    reply(popup);
    await dialog().findByText(/Instagram conectado/);
    openSpy.mockRestore();
    frame.remove();
  });

  it("Instagram sem o aplicativo da Meta: o administrador vê o passo de cadastro; o resto, o pedido ao administrador", async () => {
    api.get.mockResolvedValue({ data: { configured: false } });
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    c.click(dialog().getByRole("button", { name: /^Instagram/ }));
    c.click(provider(/Instagram/));
    expect(await dialog().findByRole("button", { name: "Cadastrar o aplicativo da Meta" })).toBeTruthy();
    expect(dialog().queryByRole("button", { name: "Entrar com o Instagram" })).toBeNull();
  });

  it("WhatsApp oficial (alvo B): até 6 cliques e 3 campos (nome sugerido, ID e token); mostra a URL e o token de verificação gerado", async () => {
    api.post.mockImplementation((url) => (url === "/channels/verify" ? Promise.resolve({ data: { ok: true, name: "Escola Exemplo" } }) : Promise.resolve({ data: { id: 53, name: "WhatsApp oficial", channel: "whatsapp_cloud" } })));
    api.get.mockResolvedValue({ data: { webhookUrl: "https://exemplo.test/webhooks/meta/53", verifyToken: "servidor" } });
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);                                                                   // 1
    c.click(provider(/WhatsApp oficial/));                // 2
    type(dialog().getByLabelText("ID do número de telefone"), "123456789012345");
    type(dialog().getByLabelText("Token de acesso"), "EAAFICTICIO");
    c.click(dialog().getByRole("button", { name: "Verificar" }));                         // 3
    await dialog().findByText(/Conferido: Escola Exemplo/);
    c.click(dialog().getByRole("button", { name: "Conectar" }));                          // 4
    await dialog().findByText(/URL de callback/);
    expect(c.n).toBeLessThanOrEqual(6);
    const body = api.post.mock.calls.find((x) => x[0] === "/whatsapp")[1];
    const cfg = JSON.parse(body.config);
    expect(cfg.phoneNumberId).toBe("123456789012345");
    expect(cfg.verifyToken).toMatch(/^[0-9a-f]{48}$/);
    expect(dialog().getByText(cfg.verifyToken)).toBeTruthy();                             // o token gerado é mostrado para colar na Meta
    expect(dialog().getByText("https://exemplo.test/webhooks/meta/53")).toBeTruthy();
  });

  it("Messenger (alvo B): 5 cliques e 2 campos", async () => {
    api.post.mockImplementation((url) => (url === "/channels/verify" ? Promise.resolve({ data: { ok: true, name: "Página Exemplo" } }) : Promise.resolve({ data: { id: 54, name: "Messenger", channel: "messenger" } })));
    api.get.mockResolvedValue({ data: { webhookUrl: "https://exemplo.test/webhooks/meta/54" } });
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);                                                         // 1
    c.click(dialog().getByRole("button", { name: /^Messenger/ }));              // 2
    c.click(provider(/Messenger/));             // 3
    type(dialog().getByLabelText("Token de acesso da página"), "EAAFICTICIO");
    type(dialog().getByLabelText("App Secret"), "segredo-ficticio");
    c.click(dialog().getByRole("button", { name: "Conectar" }));                // 4
    await dialog().findByText(/URL de callback/);
    expect(c.n).toBeLessThanOrEqual(5);
  });

  it("voltar mantém o que foi digitado; as opções avançadas começam recolhidas", async () => {
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    c.click(provider(/WhatsApp oficial/));
    expect(dialog().getByText("Opções avançadas").closest("details").open).toBe(false);
    type(dialog().getByLabelText("ID do número de telefone"), "999888777");
    c.click(dialog().getByRole("button", { name: "Voltar" }));
    c.click(provider(/WhatsApp oficial/));
    expect(dialog().getByLabelText("ID do número de telefone").value).toBe("999888777");
  });

  it("a categoria troca os provedores; a busca atravessa as categorias; sem resultado, diz", async () => {
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    expect(within(dialog().getByRole("list", { name: "Canais" })).getAllByRole("listitem")).toHaveLength(2);
    c.click(dialog().getByRole("button", { name: /^Telegram/ }));
    expect(within(dialog().getByRole("list", { name: "Canais" })).getAllByRole("listitem")).toHaveLength(1);
    expect(dialog().getByRole("list", { name: "Canais" }).textContent).toContain("Telegram (bot)");
    type(dialog().getByLabelText("Buscar canal"), "qr");
    expect(dialog().getByRole("list", { name: "Canais" }).textContent).toContain("WhatsApp por QR Code");
    type(dialog().getByLabelText("Buscar canal"), "zzz");
    expect(dialog().getByRole("status").textContent).toContain("Nenhum canal");
  });
});

describe("o detalhe do canal", () => {
  it("desconectar e excluir pedem confirmação; sem confirmar, nada é chamado", async () => {
    api.get.mockResolvedValue({ data: {} });
    api.delete.mockResolvedValue({ data: {} });
    mount(ADMIN, [WA]);
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de WhatsApp oficial Centro" }));
    const d = within(await screen.findByRole("dialog"));
    expect(d.getByTestId("cx-detail-status").textContent).toBe("Conectado");
    confirmDialog.mockResolvedValueOnce(false);
    fireEvent.click(d.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(confirmDialog).toHaveBeenCalledTimes(1));
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(d.getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/whatsappsession/11"));
    fireEvent.click(d.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/whatsapp/11"));
    expect(confirmDialog.mock.calls.every(([o]) => o.tone === "danger")).toBe(true);
  });

  it("canal desconectado: reiniciar; o QR do número que espera leitura abre na mesma janela", async () => {
    api.post.mockResolvedValue({ data: {} });
    api.get.mockResolvedValue({ data: { id: 12, qrcode: "2@fictício-qr", status: "qrcode" } });
    mount(ADMIN, [TG, QR]);
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Telegram Escola" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Reiniciar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/whatsappsession/13"));
    cleanup();
    mount(ADMIN, [TG, QR]);
    fireEvent.click(screen.getByRole("button", { name: "Ler QR Code de WhatsApp Ana" }));
    expect(await within(await screen.findByRole("dialog")).findByTestId("qr-code")).toBeTruthy();
  });

  it("nenhum token, chave ou QR vai para o console", async () => {
    const spies = ["log", "info", "warn", "error", "debug"].map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    api.post.mockImplementation((url) => (url === "/channels/verify" ? Promise.resolve({ data: { ok: true, name: "Página" } }) : Promise.resolve({ data: { id: 60, name: "Messenger", channel: "messenger" } })));
    api.get.mockResolvedValue({ data: { webhookUrl: "https://exemplo.test/w" } });
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    c.click(dialog().getByRole("button", { name: /^Messenger/ }));
    c.click(provider(/Messenger/));
    type(dialog().getByLabelText("Token de acesso da página"), "EAASEGREDOFICTICIO");
    type(dialog().getByLabelText("App Secret"), "SEGREDOAPPFICTICIO");
    c.click(dialog().getByRole("button", { name: "Conectar" }));
    await dialog().findByText(/URL de callback/);
    const logged = spies.flatMap((s) => s.mock.calls).map((a) => a.map(String).join(" ")).join("\n");
    expect(logged).not.toMatch(/EAASEGREDOFICTICIO|SEGREDOAPPFICTICIO/);
    spies.forEach((s) => s.mockRestore());
  });
});

describe("pontos da revisão (erro, coordenação, QR, rascunhos, o que a tela de sempre mostra)", () => {
  const COORD = { id: 3, profile: "user", role: "coordenacao" };

  it("falha ao carregar não vira \"nenhum canal\": mostra o erro e tenta de novo", () => {
    const reload = vi.fn();
    mount(ADMIN, [], false, { error: true, reload });
    expect(screen.queryByTestId("cx-empty")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar os canais");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("coordenação: só o QR Code aparece, o responsável é obrigatório e vai no pedido", async () => {
    api.post.mockResolvedValue({ data: { id: 70, name: "WhatsApp", channel: "whatsapp" } });
    mount(COORD, []);
    const c = clicker();
    await openModal(c);
    expect(within(dialog().getByRole("group", { name: "Categorias" })).getAllByRole("button")).toHaveLength(1);
    expect(within(dialog().getByRole("list", { name: "Canais" })).getAllByRole("listitem")).toHaveLength(1);
    type(dialog().getByLabelText("Buscar canal"), "telegram");
    expect(dialog().getByRole("status").textContent).toContain("Nenhum canal");
    type(dialog().getByLabelText("Buscar canal"), "");
    c.click(provider(/WhatsApp por QR Code/));
    const select = await dialog().findByLabelText("Responsável pelo número");
    await within(select).findByRole("option", { name: "Ana Exemplo" });
    expect(within(select).queryByRole("option", { name: "Dona" })).toBeNull();
    expect(within(select).queryByRole("option", { name: "Beto Outro Polo" })).toBeNull();   // de outro polo: o servidor recusaria
    expect(screen.getByRole("dialog").textContent).toContain("lido só por ela ou pelo administrador");
    c.click(dialog().getByRole("button", { name: "Conectar" }));
    expect((await dialog().findByRole("alert")).textContent).toContain("Escolha o responsável");
    expect(api.post).not.toHaveBeenCalled();
    type(select, "7");
    c.click(dialog().getByRole("button", { name: "Conectar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/whatsapp", expect.objectContaining({ channel: "whatsapp", ownerId: 7 })));
  });

  it("coordenação cria para outra pessoa: nada de QR nem \"Tentar de novo\"; quem é responsável lê em Conexões", async () => {
    api.post.mockResolvedValue({ data: { id: 71, name: "WhatsApp", channel: "whatsapp", ownerId: 7 } });
    mount(COORD, []);
    const c = clicker();
    await openModal(c);
    c.click(provider(/WhatsApp por QR Code/));
    const select = await dialog().findByLabelText("Responsável pelo número");
    await within(select).findByRole("option", { name: "Ana Exemplo" });
    type(select, "7");
    c.click(dialog().getByRole("button", { name: "Conectar" }));
    expect(await dialog().findByText(/lê o QR Code com o próprio celular, em Conexões/)).toBeTruthy();
    expect(dialog().queryByTestId("cx-qr")).toBeNull();
    expect(api.get).not.toHaveBeenCalledWith("/whatsapp/71");
    expect(api.put).not.toHaveBeenCalled();
  });

  it("QR Code: só o administrador e o dono do número têm \"Ler QR Code\"", async () => {
    mount(COORD, [QR]);
    expect(screen.queryByRole("button", { name: "Ler QR Code de WhatsApp Ana" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de WhatsApp Ana" }));
    expect((await screen.findByRole("dialog")).textContent).toContain("só é lido pelo responsável");
    expect(screen.queryByTestId("cx-qr")).toBeNull();
    expect(api.get).not.toHaveBeenCalledWith("/whatsapp/12");
    cleanup();
    mount(CONSULTOR, [QR]);                                  // o dono (id 7)
    expect(screen.getByRole("button", { name: "Ler QR Code de WhatsApp Ana" })).toBeTruthy();
  });

  it("fechar o diálogo apaga o que foi digitado, inclusive o token", async () => {
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    c.click(provider(/WhatsApp oficial/));
    type(dialog().getByLabelText("Token de acesso"), "EAAFICTICIO");
    c.click(dialog().getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body.innerHTML).not.toContain("EAAFICTICIO");
    await openModal(c);
    c.click(provider(/WhatsApp oficial/));
    expect(dialog().getByLabelText("Token de acesso").value).toBe("");
  });

  it("janelinha do Instagram bloqueada: o login segue na mesma página", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/channels/instagram/status" ? { configured: true } : url === "/settings" ? [] : { url: "https://instagram.exemplo.test/login" } }));
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    const real = window.location;
    delete window.location;
    window.location = { href: real.href, origin: real.origin, search: "", pathname: "/connections" };
    try {
      mount(ADMIN, []);
      const c = clicker();
      await openModal(c);
      c.click(dialog().getByRole("button", { name: /^Instagram/ }));
      c.click(provider(/Instagram/));
      c.click(await dialog().findByRole("button", { name: "Entrar com o Instagram" }));
      await waitFor(() => expect(window.location.href).toBe("https://instagram.exemplo.test/login"));
    } finally {
      window.location = real;
      openSpy.mockRestore();
    }
  });

  it("Messenger: o detalhe mostra a URL e o token de verificação, como o oficial", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/channels/14/info" ? { webhookUrl: "https://exemplo.test/webhooks/meta/14", verifyToken: "verificacao-ficticia" } : url === "/settings" ? [] : {} }));
    mount(ADMIN, [{ id: 14, name: "Messenger Escola", channel: "messenger", status: "CONNECTED" }]);
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Messenger Escola" }));
    expect(await within(await screen.findByRole("dialog")).findByText("verificacao-ficticia")).toBeTruthy();
  });

  it("como na tela de sempre: número padrão, número do relacionamento e a chave da cópia do celular", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/settings" ? [] : url === "/retention/config" ? { relationship: { whatsappId: 13 } } : {} }));
    api.put.mockResolvedValue({ data: {} });
    mount(ADMIN, [{ ...WA, isDefault: true }, TG]);
    expect(within(screen.getByTestId("cx-row-11")).getByText("Número padrão")).toBeTruthy();
    expect(await within(screen.getByTestId("cx-row-13")).findByText("Relacionamento")).toBeTruthy();
    expect(within(screen.getByTestId("cx-row-11")).queryByText("Relacionamento")).toBeNull();
    const sw = await screen.findByRole("switch", { name: /Copiar as conversas do celular/ });
    expect(sw.checked).toBe(true);
    fireEvent.click(sw);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/settings/whatsapp_copy_enabled", { value: "false" }));
    await waitFor(() => expect(sw.checked).toBe(false));
    cleanup();
    mount(CONSULTOR, [QR]);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("C1: o detalhe do canal oficial mostra o número, o ID do número e a conta, sem chave nenhuma", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/channels/11/info" ? { number: "+55 11 90000-0000", phoneNumberId: "123456789012345", accountId: "987654321098765" } : url === "/settings" ? [] : {} }));
    mount(ADMIN, [WA]);
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de WhatsApp oficial Centro" }));
    const d = within(await screen.findByRole("dialog"));
    expect(await d.findByText("+55 11 90000-0000")).toBeTruthy();
    expect(d.getByText("123456789012345")).toBeTruthy();
    expect(d.getByText("987654321098765")).toBeTruthy();
    expect(d.queryByRole("textbox")).toBeNull();
  });

  it("C2: a busca da lista acha pelo nome, sem acento nem maiúscula, e diz quando não acha", () => {
    mount(ADMIN, [WA, QR, { ...TG, name: "Telegram Matrícula" }]);
    const box = screen.getByLabelText("Buscar pelo nome");
    type(box, "matricula");
    expect(screen.getByTestId("cx-row-13")).toBeTruthy();
    expect(screen.queryByTestId("cx-row-11")).toBeNull();
    expect(screen.getByText("1 de 3 canais")).toBeTruthy();
    type(box, "zzz");
    expect(screen.getByText("Nenhum canal com esse nome.")).toBeTruthy();
    type(box, "");
    expect(screen.getByTestId("cx-row-11")).toBeTruthy();
  });

  it("C4: antes de criar um número por QR Code aparecem as vagas e os intervalos; sem vaga, não cria", async () => {
    const pace = { gapMs: 1500, automatedGapMs: 1800, perMinute: 20, typingMinMs: 1000, typingMaxMs: 3500 };
    let used = 1;
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/channels" ? [{ type: "whatsapp", limits: { max: 3, used }, pace }] : url === "/settings" ? [] : {} }));
    mount(ADMIN, []);
    const c = clicker();
    await openModal(c);
    c.click(provider(/WhatsApp por QR Code/));
    expect((await dialog().findByTestId("cx-qr-room")).textContent).toContain("2 de 3 livres");
    expect(screen.getByRole("dialog").textContent).toContain("pelo menos 1,5 s (equipe) e 1,8 s (automações)");
    expect(screen.getByRole("dialog").textContent).toContain("de 1 s a 3,5 s");
    expect(dialog().getByRole("button", { name: "Conectar" }).disabled).toBe(false);
    cleanup();
    used = 3;
    mount(ADMIN, []);
    await openModal(c);
    c.click(provider(/WhatsApp por QR Code/));
    expect((await dialog().findByTestId("cx-qr-room")).textContent).toContain("estão ocupadas");
    expect(dialog().getByRole("button", { name: "Conectar" }).disabled).toBe(true);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("desconectada de propósito: diz quem e quando, não conta como problema e o botão é Conectar", async () => {
    api.post.mockResolvedValue({ data: {} });
    mount(ADMIN, [{ ...TG, disconnectedAt: "2027-03-10T12:30:00.000Z", disconnectedByName: "Pessoa Exemplo" }]);
    const row = within(screen.getByTestId("cx-row-13"));
    expect(row.getByText(/Desconectada por Pessoa Exemplo em 10\/03 às/)).toBeTruthy();
    expect(row.queryByText(/Use Reiniciar/)).toBeNull();
    expect(screen.getByRole("group", { name: "Resumo dos canais" }).textContent).toContain("0com problema");
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Telegram Escola" }));
    const d = within(await screen.findByRole("dialog"));
    expect(d.queryByRole("button", { name: "Reiniciar" })).toBeNull();
    fireEvent.click(d.getByRole("button", { name: "Conectar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/whatsappsession/13"));
  });
});

import { unstableNote } from "../pages/Connections/v2/catalog";
describe("aviso preventivo de conexão instável", () => {
  const now = Date.now();
  it("avisa durante a reconexão automática e logo após voltar; fica quieto quando está estável", () => {
    expect(unstableNote({ channel: "whatsapp", status: "OPENING", statusNote: "Abrindo de novo (tentativa 2)." }, now)).toMatch(/instável/);
    expect(unstableNote({ channel: "whatsapp", status: "CONNECTED", lastAttemptAt: new Date(now - 5 * 60000).toISOString() }, now)).toMatch(/Reconectou há pouco/);
    expect(unstableNote({ channel: "whatsapp", status: "CONNECTED", lastAttemptAt: new Date(now - 5 * 3600000).toISOString() }, now)).toBe("");
    expect(unstableNote({ channel: "whatsapp", status: "OPENING", statusNote: "QR Code lido; carregando as conversas" }, now)).toBe("");
    expect(unstableNote({ channel: "telegram", status: "OPENING", statusNote: "tentativa 2" }, now)).toBe("");
  });
});

import { qrWasRead } from "../pages/Connections/v2/catalog";
describe("QR Code lido muda o estado na hora", () => {
  it("mesmo com o status atrasado em qrcode, a nota de QR lido vale: conectando, não aguardando", () => {
    const w = { status: "qrcode", statusNote: "QR Code lido; carregando as conversas do WhatsApp Web (pode levar alguns minutos)." };
    expect(qrWasRead(w)).toBe(true);
    expect(statusOf(w).text).toMatch(/QR Code lido/);
    expect(statusOf({ status: "qrcode", statusNote: "Aguardando a leitura" }).text).toBe("Aguardando a leitura do QR Code");
  });
});
