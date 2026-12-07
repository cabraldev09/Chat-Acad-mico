import { describe, expect, it, vi } from "vitest";

import { graphReason, verifyChannel } from "../../src/services/ChannelServices/VerifyCredentials";

// T02 "Verificar": o provedor é simulado (nenhuma chamada de verdade; tokens fictícios)
const TG = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const fakeHttp = (impl: Partial<{ get: any; post: any }>) => ({ get: vi.fn(), post: vi.fn(), ...impl }) as any;

describe("verificar o token antes de salvar", () => {
  it("Telegram: o nome do bot quando vale; recusa o formato errado sem chamar o Telegram; 401 vira texto", async () => {
    const ok = fakeHttp({ post: vi.fn().mockResolvedValue({ data: { result: { first_name: "Bot Exemplo", username: "exemplo_bot" } } }) });
    expect(await verifyChannel("telegram", { botToken: TG }, ok)).toEqual({ ok: true, name: "Bot Exemplo" });
    const never = fakeHttp({});
    const bad = await verifyChannel("telegram", { botToken: "abc" }, never);
    expect(bad.ok).toBe(false);
    expect(bad.reason).toMatch(/@BotFather/);
    expect(never.post).not.toHaveBeenCalled();
    const refused = fakeHttp({ post: vi.fn().mockRejectedValue({ response: { status: 401 } }) });
    expect((await verifyChannel("telegram", { botToken: TG }, refused)).reason).toMatch(/não reconheceu/);
    const offline = fakeHttp({ post: vi.fn().mockRejectedValue(new Error("rede")) });
    expect((await verifyChannel("telegram", { botToken: TG }, offline)).reason).toMatch(/Tente de novo/);
  });

  it("WhatsApp oficial: o nome verificado do número; token vencido, sem permissão e número errado têm texto próprio; o token vai no cabeçalho, nunca na consulta", async () => {
    const get = vi.fn().mockResolvedValue({ data: { verified_name: "Escola Exemplo", display_phone_number: "+55 11 90000-0000" } });
    expect(await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "EAAFICTICIO" }, fakeHttp({ get }))).toEqual({ ok: true, name: "Escola Exemplo" });
    const [url, options] = get.mock.calls[0];
    expect(url).not.toContain("EAAFICTICIO");
    expect(JSON.stringify(options.params)).not.toContain("EAAFICTICIO");
    expect(options.headers.Authorization).toBe("Bearer EAAFICTICIO");
    const err = (code: number, status = 400) => fakeHttp({ get: vi.fn().mockRejectedValue({ response: { status, data: { error: { code } } } }) });
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "x" }, err(190, 401))).reason).toMatch(/venceu/);
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "x" }, err(200, 403))).reason).toMatch(/permissão/);
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "x" }, err(100))).reason).toMatch(/Não achei/);
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "12ab", accessToken: "x" }, fakeHttp({}))).reason).toMatch(/só números/);
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "" }, fakeHttp({}))).reason).toMatch(/token/);
  });

  it("Messenger: o nome da página; sem rede, texto de tentar de novo", async () => {
    const ok = fakeHttp({ get: vi.fn().mockResolvedValue({ data: { name: "Página Exemplo" } }) });
    expect(await verifyChannel("messenger", { accessToken: "EAAFICTICIO" }, ok)).toEqual({ ok: true, name: "Página Exemplo" });
    expect((await verifyChannel("messenger", { accessToken: "x" }, fakeHttp({ get: vi.fn().mockRejectedValue(new Error("rede")) }))).reason).toBe(graphReason({}));
    expect(graphReason({})).toMatch(/Tente de novo/);
  });

  it("canal sem conferência automática é erro de pedido", async () => {
    await expect(verifyChannel("webchat", {})).rejects.toMatchObject({ message: "ERR_CHANNEL_NOT_VERIFIABLE" });
  });
});
