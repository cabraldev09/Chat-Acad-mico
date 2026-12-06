import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));

import api from "../services/api";
import FacebookDialog from "../pages/Connections/FacebookDialog";
import { FACEBOOK_TEXT, facebookLogin, facebookResult, facebookState } from "../pages/Connections/facebookState";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("login do Facebook: os estados da conexão", () => {
  it("carregando, sem app, desligado e pronto", () => {
    expect(facebookState(null)).toBe("loading");
    expect(facebookState({ configured: false, enabled: true })).toBe("setup");
    expect(facebookState({ configured: true, enabled: false })).toBe("off");
    expect(facebookState({ configured: true, enabled: true })).toBe("ready");
    expect(FACEBOOK_TEXT.off(false)).toMatch(/token colado/);
  });
  it("o resultado do login volta no endereço", () => {
    expect(facebookResult("")).toBeNull();
    expect(facebookResult("?facebook=ok&paginas=1")).toEqual({ ok: true, warn: false, text: "1 Página do Facebook conectada." });
    const partial = facebookResult("?facebook=ok&paginas=2&faltou=pages_messaging");
    expect(partial.warn).toBe(true);
    expect(partial.text).toMatch(/2 Páginas.*pages_messaging/);
    expect(facebookResult("?facebook=erro&motivo=Negado")).toEqual({ ok: false, text: "Negado" });
  });
  it("só a conexão do Messenger feita pelo login conta como login", () => {
    expect(facebookLogin({ channel: "messenger", config: JSON.stringify({ mode: "fb_login", pageName: "Escola" }) }).pageName).toBe("Escola");
    expect(facebookLogin({ channel: "messenger", config: JSON.stringify({ accessToken: "••••1234" }) })).toBeNull();
    expect(facebookLogin({ channel: "instagram", config: JSON.stringify({ mode: "fb_login" }) })).toBeNull();
  });
});

describe("login do Facebook: o diálogo", () => {
  const status = (data) => api.get.mockImplementation((url) => (url === "/channels/facebook/status" ? Promise.resolve({ data }) : Promise.reject(new Error(url))));

  it("desligado: explica e não deixa entrar", async () => {
    status({ configured: true, enabled: false, canConfigure: false });
    render(<FacebookDialog open onClose={() => {}} canConfigure={false} />);
    await waitFor(() => expect(screen.getByTestId("facebook-state").textContent).toMatch(/desligado/));
    expect(screen.getByRole("button", { name: "Entrar com o Facebook" }).disabled).toBe(true);
  });

  it("sem app cadastrado, para quem não é administrador: pede para falar com a administração", async () => {
    status({ configured: false, enabled: false });
    render(<FacebookDialog open onClose={() => {}} canConfigure={false} />);
    await waitFor(() => expect(screen.getByTestId("facebook-state").textContent).toMatch(/Peça ao administrador/));
  });

  it("pronto: o botão leva ao login do Facebook", async () => {
    status({ configured: true, enabled: true });
    api.get.mockImplementation((url) => (url === "/channels/facebook/status"
      ? Promise.resolve({ data: { configured: true, enabled: true } })
      : Promise.resolve({ data: { url: "#login" } })));
    render(<FacebookDialog open onClose={() => {}} canConfigure={false} />);
    const button = await screen.findByRole("button", { name: "Entrar com o Facebook" });
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/channels/facebook/authorize", { params: {} }));
  });

  it("erro ao carregar: mostra o erro e deixa tentar de novo", async () => {
    api.get.mockRejectedValue(new Error("rede"));
    render(<FacebookDialog open onClose={() => {}} canConfigure={false} />);
    await screen.findByText("Não foi possível carregar a configuração do Facebook.");
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });
});
