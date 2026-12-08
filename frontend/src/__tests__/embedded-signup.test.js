import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: vi.fn(() => Promise.resolve({ data: { users: [] } })) }));

import api from "../services/api";
import ConnectDialog from "../pages/Connections/v2/ConnectDialog";
import { loginOptions, readSignupMessage, resetFacebookSdk } from "../pages/Connections/embeddedSignup";

// WhatsApp oficial em um clique (Cadastro Incorporado da Meta): o SDK do Facebook é simulado (nenhuma chamada sai do teste; ids fictícios)
const READY = { configured: true, appId: "1234567890", configId: "987654321098", version: "v22.0", missing: [] };
const OFF = { configured: false, missing: ["ID da configuração do Cadastro Incorporado"] };
const meta = (payload, origin = "https://www.facebook.com") => new MessageEvent("message", { origin, data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", version: 3, ...payload }) });

let fbCallback = null;
beforeEach(() => {
  resetFacebookSdk();
  fbCallback = null;
  window.FB = { __esReady: true, init: vi.fn(), login: vi.fn((cb) => { fbCallback = cb; }) };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); delete window.FB; });

describe("a mensagem da janela da Meta", () => {
  it("só vale a do Facebook com o tipo do Cadastro Incorporado", () => {
    expect(readSignupMessage(meta({ event: "FINISH", data: { phone_number_id: "111", waba_id: "222" } }))).toEqual({ kind: "finish", phoneNumberId: "111", wabaId: "222" });
    expect(readSignupMessage(meta({ event: "FINISH", data: { phone_number_id: "111", waba_id: "222" } }, "https://web.facebook.com")).kind).toBe("finish");
    expect(readSignupMessage(meta({ event: "FINISH", data: { phone_number_id: "111" } }, "https://outro.site"))).toBeNull();
    expect(readSignupMessage(new MessageEvent("message", { origin: "https://www.facebook.com", data: "não é json" }))).toBeNull();
    expect(readSignupMessage(new MessageEvent("message", { origin: "https://www.facebook.com", data: { type: "OUTRO" } }))).toBeNull();
    expect(readSignupMessage(meta({ event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } }))).toEqual({ kind: "cancel", step: "PHONE_NUMBER_SETUP" });
    expect(readSignupMessage(meta({ event: "CANCEL", data: { error_message: "Falhou" } }))).toEqual({ kind: "error", text: "Falhou" });
  });

  it("o login pede o código com a configuração do Cadastro Incorporado", () => {
    expect(loginOptions("987654321098")).toEqual({ config_id: "987654321098", response_type: "code", override_default_response_type: true, extras: { setup: {}, featureType: "", sessionInfoVersion: "3" } });
  });
});

describe("Conectar canal: WhatsApp oficial", () => {
  const mount = (status) => {
    api.get.mockImplementation((url) => (url === "/channels/meta/embedded-signup" ? (status instanceof Error ? Promise.reject(status) : Promise.resolve({ data: status })) : Promise.resolve({ data: [] })));
    render(<ConnectDialog open onClose={() => {}} whatsApps={[]} canConfigureMeta onSetupFacebook={vi.fn()} />);
    fireEvent.click(within(screen.getByRole("list", { name: "Canais" })).getByRole("button", { name: /WhatsApp oficial/ }));
  };

  it("configurado: o botão Entrar com o Facebook vem na frente e os campos de token ficam em Opções avançadas", async () => {
    mount(READY);
    expect(await screen.findByRole("button", { name: "Entrar com o Facebook" })).toBeTruthy();
    expect(screen.getByLabelText("Nome da conexão").value).toBe("WhatsApp oficial");
    expect(screen.getByLabelText("Código PIN (opcional)").type).toBe("password");
    const advanced = screen.getByText(/Opções avançadas: conectar colando/).closest("details");
    expect(within(advanced).getByLabelText("ID do número de telefone")).toBeTruthy();
    expect(within(advanced).getByLabelText("Token de acesso")).toBeTruthy();
    expect(within(advanced).getByRole("button", { name: "Conectar" })).toBeTruthy();
  });

  it("FINISH: envia o código, os ids, o nome e o PIN ao servidor", async () => {
    mount(READY);
    await screen.findByRole("button", { name: "Entrar com o Facebook" });
    // PIN com letras: só os números ficam
    fireEvent.change(screen.getByLabelText("Código PIN (opcional)"), { target: { value: "12a3456" } });
    fireEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(screen.getByLabelText("Código PIN (opcional)").type).toBe("text");
    fireEvent.change(screen.getByLabelText("Nome da conexão"), { target: { value: "Oficial Centro" } });
    api.post.mockResolvedValue({ data: { id: 31, name: "Oficial Centro", number: "+55 11 90000-0000", created: true, registered: true } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar com o Facebook" }));
    expect(window.FB.login).toHaveBeenCalledTimes(1);
    expect(window.FB.login.mock.calls[0][1]).toEqual(loginOptions("987654321098"));
    expect(screen.getByRole("status").textContent).toMatch(/janela do Facebook/);
    // a mensagem de outro site é ignorada
    act(() => { window.dispatchEvent(meta({ event: "FINISH", data: { phone_number_id: "999", waba_id: "888" } }, "https://outro.site")); });
    act(() => { window.dispatchEvent(meta({ event: "FINISH", data: { phone_number_id: "1110001110001", waba_id: "2220002220002" } })); });
    expect(api.post).not.toHaveBeenCalled();
    await act(async () => { fbCallback({ authResponse: { code: "AQcodigoFICTICIO" } }); });
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/channels/meta/embedded-signup", { code: "AQcodigoFICTICIO", phoneNumberId: "1110001110001", wabaId: "2220002220002", name: "Oficial Centro", pin: "123456" }));
    expect(await screen.findByText(/Número conectado pelo Facebook/)).toBeTruthy();
    expect(screen.queryByText("URL de callback")).toBeNull();
  });

  it("FINISH só com a conta (sem o número): manda assim mesmo, e o servidor descobre o número", async () => {
    mount(READY);
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com o Facebook" }));
    api.post.mockResolvedValue({ data: { id: 32, name: "WhatsApp oficial", number: "+55 69 90000-0000", created: true, registered: false } });
    act(() => { window.dispatchEvent(meta({ event: "FINISH_ONLY_WABA", data: { waba_id: "2220002220002" } })); });
    await act(async () => { fbCallback({ authResponse: { code: "AQcodigoFICTICIO" } }); });
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/channels/meta/embedded-signup", { code: "AQcodigoFICTICIO", phoneNumberId: "", wabaId: "2220002220002", name: "WhatsApp oficial" }));
    expect(screen.queryByText(/não informou o número/)).toBeNull();
  });

  it("o código chegou e o aviso da janela não: depois de alguns segundos manda sem os ids", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mount(READY);
      fireEvent.click(await screen.findByRole("button", { name: "Entrar com o Facebook" }));
      api.post.mockResolvedValue({ data: { id: 33, name: "WhatsApp oficial", number: null, created: true, registered: false } });
      await act(async () => { fbCallback({ authResponse: { code: "AQcodigoFICTICIO" } }); });
      expect(api.post).not.toHaveBeenCalled();
      await act(async () => { vi.advanceTimersByTime(4000); });
      await waitFor(() => expect(api.post).toHaveBeenCalledWith("/channels/meta/embedded-signup", { code: "AQcodigoFICTICIO", phoneNumberId: "", wabaId: "", name: "WhatsApp oficial" }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("CANCEL: mostra o aviso em português e nada vai ao servidor", async () => {
    mount(READY);
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com o Facebook" }));
    act(() => { window.dispatchEvent(meta({ event: "CANCEL", data: { current_step: "WABA_PHONE_PROFILE_PICKER" } })); });
    act(() => { fbCallback({ authResponse: null, status: "unknown" }); });
    expect((await screen.findByRole("alert")).textContent).toMatch(/login foi cancelado/);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("o erro do servidor aparece traduzido", async () => {
    mount(READY);
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com o Facebook" }));
    api.post.mockRejectedValue({ response: { status: 400, data: { error: "ERR_EMBEDDED_SIGNUP_PIN_MISMATCH" } } });
    act(() => { window.dispatchEvent(meta({ event: "FINISH", data: { phone_number_id: "1110001110001", waba_id: "2220002220002" } })); });
    await act(async () => { fbCallback({ authResponse: { code: "AQcodigoFICTICIO" } }); });
    expect((await screen.findByRole("alert")).textContent).toMatch(/PIN não confere/);
  });

  it("configurado mas sem o ID da configuração: avisa em português e não abre a janela da Meta", async () => {
    mount({ ...READY, configId: "" });
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com o Facebook" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Falta o ID da configuração/);
    expect(window.FB.login).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("ID da configuração com letras: não abre a janela da Meta", async () => {
    mount({ ...READY, configId: "abc" });
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com o Facebook" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/configuração/);
    expect(window.FB.login).not.toHaveBeenCalled();
  });

  it("já configurado: quem administra ainda acha o botão para editar o app e o ID da configuração", async () => {
    mount(READY);
    expect(await screen.findByRole("button", { name: "Editar o app e o ID da configuração" })).toBeTruthy();
  });

  it("sem configuração: sem botão, com o aviso do que falta, e o formulário de token na frente", async () => {
    mount(OFF);
    expect(await screen.findByTestId("cx-es-off")).toBeTruthy();
    expect(screen.getByTestId("cx-es-off").textContent).toMatch(/ID da configuração do Cadastro Incorporado/);
    expect(screen.queryByRole("button", { name: "Entrar com o Facebook" })).toBeNull();
    expect(screen.getByLabelText("ID do número de telefone").closest("details")).toBeNull();
    expect(screen.getByRole("button", { name: "Configurar o login com o Facebook" })).toBeTruthy();
    expect(window.FB.login).not.toHaveBeenCalled();
  });
});

describe("formulário antigo (Adicionar conexão)", () => {
  // o nome do campo no painel da Meta (vem do servidor assim)
  const PNID = "Phone Number ID";
  const CHANNELS = [{ type: "whatsapp", label: "WhatsApp (QR Code)", fields: [] }, { type: "whatsapp_cloud", label: "WhatsApp Cloud API (oficial)", fields: [{ key: "phoneNumberId", label: PNID }, { key: "accessToken", label: "Access Token", secret: true }] }];
  const mountOld = async (status) => {
    const { default: WhatsAppModal } = await import("../components/WhatsAppModal");
    const { AuthContext } = await import("../context/Auth/AuthContext");
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/channels/meta/embedded-signup" ? status : url === "/channels" ? CHANNELS : [] }));
    render(<AuthContext.Provider value={{ user: { id: 1, profile: "admin", role: "admin" } }}><WhatsAppModal open onClose={() => {}} initialChannel="whatsapp_cloud" /></AuthContext.Provider>);
  };

  it("configurado: Entrar com o Facebook na frente e o token em Opções avançadas; o clique abre o login da Meta", async () => {
    await mountOld(READY);
    const button = await screen.findByRole("button", { name: "Entrar com o Facebook" });
    const advanced = screen.getByText(/Opções avançadas: conectar colando/).closest("details");
    expect(within(advanced).getByLabelText(PNID)).toBeTruthy();
    expect(screen.getByLabelText("Código PIN (opcional)").type).toBe("password");
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "Oficial Norte" } });
    fireEvent.click(button);
    expect(window.FB.login).toHaveBeenCalledTimes(1);
    act(() => { window.dispatchEvent(meta({ event: "FINISH", data: { phone_number_id: "1110001110001", waba_id: "2220002220002" } })); });
    api.post.mockResolvedValue({ data: { id: 32, name: "Oficial Norte" } });
    await act(async () => { fbCallback({ authResponse: { code: "AQcodigoFICTICIO" } }); });
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/channels/meta/embedded-signup", { code: "AQcodigoFICTICIO", phoneNumberId: "1110001110001", wabaId: "2220002220002", name: "Oficial Norte" }));
  });

  it("sem configuração: os campos de sempre na frente, com o aviso", async () => {
    await mountOld(OFF);
    expect(await screen.findByTestId("es-off")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Entrar com o Facebook" })).toBeNull();
    expect(screen.getByLabelText(PNID).closest("details")).toBeNull();
  });
});
