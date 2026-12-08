import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));

import api from "../services/api";
import TiktokAccounts from "../pages/Posts/TiktokAccounts";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// Em produção (dezembro de 2026) as telas saíram antes da API: a API no ar não tinha as rotas de Publicações e respondia 404 com a página
// padrão do Express ("Cannot GET"), sem código de erro. A tela dizia "Confira a conexão", o que não ajudava em nada.
const expressNotFound = (url) => Object.assign(new Error("Request failed with status code 404"), {
  response: { status: 404, data: `<!DOCTYPE html><pre>Cannot GET ${url}</pre>` },
});
const APP = { clientKey: "", clientSecret: "", configured: false, enabled: false, audited: false, uploadMode: "file", redirectUri: "https://api.escola.test/oauth/tiktok/callback", scopes: ["user.info.basic", "video.publish"], publicUrlIsHttps: true };

describe("Contas do TikTok sem o app cadastrado", () => {
  it("administração: mostra o formulário de cadastro, sem erro", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/posts/tiktok/app" ? APP : { configured: false, enabled: false, audited: false, canConfigure: true, accounts: [] } }));
    render(<TiktokAccounts open onClose={() => {}} onChanged={() => {}} />);
    expect(await screen.findByLabelText("Client key")).toBeTruthy();
    expect(screen.getByText(/O TikTok ainda não está ligado/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("outros perfis: diz que a administração ainda não ligou o TikTok, sem erro", async () => {
    api.get.mockResolvedValue({ data: { configured: false, enabled: false, audited: false, canConfigure: false, accounts: [] } });
    render(<TiktokAccounts open onClose={() => {}} onChanged={() => {}} />);
    expect(await screen.findByText("A administração ainda não ligou o TikTok")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(1);
  });
  it("a API ainda não tem a rota (404 sem código): diz que chega com a atualização do servidor, não pede para conferir a conexão", async () => {
    api.get.mockImplementation((url) => Promise.reject(expressNotFound(url)));
    render(<TiktokAccounts open onClose={() => {}} onChanged={() => {}} />);
    expect(await screen.findByText(/ainda não chegou ao servidor/)).toBeTruthy();
    expect(screen.queryByText(/Confira a conexão/)).toBeNull();
  });
  it("só o app não carregou: as contas aparecem e o erro fica no formulário", async () => {
    api.get.mockImplementation((url) => (url === "/posts/tiktok/app"
      ? Promise.reject(Object.assign(new Error("x"), { response: { status: 500, data: { error: "ERR_INTERNAL" } } }))
      : Promise.resolve({ data: { configured: true, enabled: true, audited: false, canConfigure: true, accounts: [{ id: 21, name: "Escola Centro", status: "CONNECTED", missing: [] }] } })));
    render(<TiktokAccounts open onClose={() => {}} onChanged={() => {}} />);
    expect(await screen.findByText("Escola Centro")).toBeTruthy();
    expect(await screen.findByText(/Não foi possível carregar o app do TikTok/)).toBeTruthy();
  });
});
