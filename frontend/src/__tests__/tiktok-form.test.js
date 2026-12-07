import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));

import api from "../services/api";
import { commercialLabel, consentLinks, emptyTiktokOptions, privacyChoices, tiktokProblem, tiktokResult } from "../pages/Posts/tiktok";
import TiktokOptions from "../pages/Posts/TiktokOptions";
import TiktokAccounts from "../pages/Posts/TiktokAccounts";
import { kindsOf, networkOf } from "../pages/Posts/calendar";
import { emptyPost } from "../pages/Posts/PostEditor";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const CREATOR = {
  nickname: "Escola Centro", username: "escola", privacyOptions: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"],
  commentDisabled: false, duetDisabled: true, stitchDisabled: false, maxDurationSec: 600, audited: false,
};

describe("TikTok: as regras do formulário", () => {
  it("começa sem privacidade escolhida e com as interações e o conteúdo comercial desligados", () => {
    expect(emptyTiktokOptions()).toEqual({ privacyLevel: "", allowComment: false, allowDuet: false, allowStitch: false, commercial: { on: false, yourBrand: false, branded: false }, durationSec: null });
    expect(tiktokProblem(emptyTiktokOptions(), CREATOR)).toMatch(/quem pode ver/);
  });

  it("a privacidade vem das opções da conta; antes da auditoria só Só eu fica liberado", () => {
    const before = privacyChoices(CREATOR, { audited: false });
    expect(before.map((c) => c.value)).toEqual(["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"]);
    expect(before.filter((c) => !c.disabled).map((c) => c.value)).toEqual(["SELF_ONLY"]);
    const after = privacyChoices(CREATOR, { audited: true });
    expect(after.every((c) => !c.disabled)).toBe(true);
    // branded content cannot be private
    expect(privacyChoices(CREATOR, { audited: true, branded: true }).find((c) => c.value === "SELF_ONLY").disabled).toBe(true);
  });

  it("conteúdo comercial ligado pede uma escolha; conteúdo de marca não pode ser privado", () => {
    const base = { ...emptyTiktokOptions(), privacyLevel: "SELF_ONLY", durationSec: 30 };
    expect(tiktokProblem(base, CREATOR)).toBeNull();
    expect(tiktokProblem({ ...base, commercial: { on: true, yourBrand: false, branded: false } }, CREATOR)).toMatch(/Sua marca/);
    expect(tiktokProblem({ ...base, privacyLevel: "PUBLIC_TO_EVERYONE", commercial: { on: true, yourBrand: false, branded: true } }, { ...CREATOR, audited: true })).toBeNull();
    expect(tiktokProblem({ ...base, commercial: { on: true, yourBrand: false, branded: true } }, CREATOR)).toMatch(/não pode ser privado/);
    expect(tiktokProblem({ ...base, privacyLevel: "PUBLIC_TO_EVERYONE" }, CREATOR)).toMatch(/auditoria/);
    expect(tiktokProblem({ ...base, privacyLevel: "FOLLOWER_OF_CREATOR" }, { ...CREATOR, audited: true })).toMatch(/não oferece/);
  });

  it("vídeo mais longo que o permitido para a conta", () => {
    const base = { ...emptyTiktokOptions(), privacyLevel: "SELF_ONLY" };
    expect(tiktokProblem({ ...base, durationSec: 601 }, CREATOR)).toMatch(/até 600 segundos/);
    expect(tiktokProblem({ ...base, durationSec: 600 }, CREATOR)).toBeNull();
    expect(tiktokProblem(base, null)).toMatch(/dados da conta/);
  });

  it("o rótulo e o texto de consentimento seguem o que foi marcado", () => {
    expect(commercialLabel({ on: true, yourBrand: true, branded: false })).toMatch(/Conteúdo promocional/);
    expect(commercialLabel({ on: true, yourBrand: true, branded: true })).toMatch(/Parceria paga/);
    expect(commercialLabel({ on: false })).toBeNull();
    expect(consentLinks({ on: false }).map((l) => l.label)).toEqual(["Declaração de Uso de Música"]);
    expect(consentLinks({ on: true, branded: true }).map((l) => l.label)).toEqual(["Política de Conteúdo de Marca", "Declaração de Uso de Música"]);
  });

  it("a volta do login: conectou, faltou permissão ou deu erro", () => {
    expect(tiktokResult("?tiktok=ok&conta=Escola")).toEqual({ ok: true, text: "Conta do TikTok conectada: Escola." });
    expect(tiktokResult("?tiktok=ok&conta=Escola&faltou=video.publish").text).toMatch(/video\.publish/);
    expect(tiktokResult("?tiktok=erro&motivo=Negado")).toEqual({ ok: false, text: "Não foi possível conectar o TikTok: Negado" });
    expect(tiktokResult("?x=1")).toBeNull();
  });

  it("a rede TikTok: só vídeo, pela conta própria, sem primeiro comentário nem automação", () => {
    expect(kindsOf("tiktok").map((k) => k.value)).toEqual(["video"]);
    expect(networkOf("tiktok")).toMatchObject({ comments: false, firstComment: false, ownAccounts: true });
    expect(emptyPost({ connections: [{ id: 7, network: "instagram" }], accounts: [{ id: 21, network: "tiktok" }] }, "tiktok")).toMatchObject({ network: "tiktok", kind: "video", accountId: 21, options: emptyTiktokOptions() });
  });
});

describe("TikTok: o formulário na tela", () => {
  const renderOptions = (props = {}) => {
    const onChange = vi.fn();
    const onProblem = vi.fn();
    const utils = render(<TiktokOptions accountId={21} value={emptyTiktokOptions()} onChange={onChange} onProblem={onProblem} {...props} />);
    return { ...utils, onChange, onProblem };
  };

  it("mostra quem publica, a privacidade sem valor marcado e as interações que o criador desligou bloqueadas", async () => {
    api.get.mockResolvedValueOnce({ data: CREATOR });
    renderOptions();
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(await screen.findByText(/Publicando como/)).toBeTruthy();
    expect(screen.getByText("Escola Centro")).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith("/posts/tiktok/creator/21");
    expect(screen.getByLabelText("Quem pode ver").value).toBe("");
    expect(screen.getByRole("checkbox", { name: /Permitir dueto/ }).disabled).toBe(true);
    expect(screen.getByRole("checkbox", { name: /Permitir comentários/ }).disabled).toBe(false);
    expect(screen.getByRole("checkbox", { name: /Permitir comentários/ }).checked).toBe(false);
    expect(screen.getAllByText(/auditoria/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Declaração de Uso de Música/)).toBeTruthy();
  });

  it("conteúdo comercial ligado sem escolha: avisa e o problema bloqueia o agendamento", async () => {
    api.get.mockResolvedValueOnce({ data: CREATOR });
    const value = { ...emptyTiktokOptions(), privacyLevel: "SELF_ONLY", commercial: { on: true, yourBrand: false, branded: false } };
    const { onProblem } = renderOptions({ value });
    await screen.findByText(/Publicando como/);
    await waitFor(() => expect(onProblem).toHaveBeenLastCalledWith(expect.stringMatching(/Sua marca/)));
    expect(screen.getByRole("alert").textContent).toMatch(/Sua marca/);
    fireEvent.click(screen.getByRole("checkbox", { name: /Sua marca/ }));
    expect(screen.getByRole("checkbox", { name: /Sua marca/ })).toBeTruthy();
  });

  it("não conseguiu consultar a conta: mostra o erro e tenta de novo", async () => {
    api.get.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce({ data: CREATOR });
    const { onProblem } = renderOptions();
    expect(await screen.findByText(/Não foi possível consultar a conta/)).toBeTruthy();
    expect(onProblem).toHaveBeenLastCalledWith(expect.stringMatching(/dados da conta/));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/Publicando como/)).toBeTruthy();
  });
});

describe("TikTok: as contas", () => {
  it("vazio: explica e oferece conectar", async () => {
    api.get.mockResolvedValueOnce({ data: { configured: true, enabled: true, audited: false, canConfigure: false, accounts: [] } });
    render(<TiktokAccounts open onClose={() => {}} onChanged={() => {}} />);
    expect(await screen.findByText(/Nenhuma conta do TikTok conectada/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar conta do TikTok" })).toBeTruthy();
  });
  it("lista as contas, mostra a permissão que faltou e remove", async () => {
    api.get.mockResolvedValue({ data: { configured: true, enabled: true, audited: false, canConfigure: false, accounts: [{ id: 21, name: "Escola Centro", status: "CONNECTED", missing: ["video.publish"] }] } });
    api.delete.mockResolvedValueOnce({});
    render(<TiktokAccounts open onClose={() => {}} onChanged={() => {}} />);
    const item = await screen.findByRole("listitem");
    expect(within(item).getByText("Escola Centro")).toBeTruthy();
    expect(within(item).getByText(/video\.publish/)).toBeTruthy();
    fireEvent.click(within(item).getByRole("button", { name: "Remover a conta Escola Centro" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/posts/tiktok/accounts/21"));
  });
  it("app não cadastrado, para quem não é administração: diz quem cadastra", async () => {
    api.get.mockResolvedValueOnce({ data: { configured: false, enabled: false, audited: false, canConfigure: false, accounts: [] } });
    render(<TiktokAccounts open onClose={() => {}} onChanged={() => {}} />);
    expect(await screen.findByText(/A administração cadastra o app do TikTok/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar conta do TikTok" })).toBeNull();
  });
  it("erro ao carregar: oferece tentar de novo", async () => {
    api.get.mockRejectedValueOnce(new Error("x"));
    render(<TiktokAccounts open onClose={() => {}} onChanged={() => {}} />);
    expect(await screen.findByText(/Não foi possível carregar as contas do TikTok/)).toBeTruthy();
  });
});
