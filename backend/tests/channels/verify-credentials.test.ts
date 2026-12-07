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
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "EAAFICTICIO" }, err(190, 401))).reason).toMatch(/venceu/);
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "EAAFICTICIO" }, err(200, 403))).reason).toMatch(/permissão/);
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "EAAFICTICIO" }, err(100))).reason).toMatch(/Não achei/);
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "12ab", accessToken: "EAAFICTICIO" }, fakeHttp({}))).reason).toMatch(/só números/);
    expect((await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "" }, fakeHttp({}))).reason).toMatch(/token/);
  });

  it("Messenger: o nome da página; sem rede, texto de tentar de novo", async () => {
    const ok = fakeHttp({ get: vi.fn().mockResolvedValue({ data: { name: "Página Exemplo" } }) });
    expect(await verifyChannel("messenger", { accessToken: "EAAFICTICIO" }, ok)).toEqual({ ok: true, name: "Página Exemplo" });
    expect((await verifyChannel("messenger", { accessToken: "EAAFICTICIO" }, fakeHttp({ get: vi.fn().mockRejectedValue(new Error("rede")) }))).reason).toBe(graphReason({}));
    expect(graphReason({})).toMatch(/Tente de novo/);
  });

  it("token da Meta fora do formato é recusado sem chamar a Meta (espaço, quebra de linha, curto, longo demais)", async () => {
    for (const accessToken of ["curto", "EAA com espaço 12345", "EAAFICTICIO\r\nX-Outro: 1", `E${"A".repeat(1000)}`]) {
      for (const type of ["whatsapp_cloud", "messenger"]) {
        const never = fakeHttp({});
        const r = await verifyChannel(type, { phoneNumberId: "123456789", accessToken }, never);
        expect(r.ok).toBe(false);
        expect(r.reason).toMatch(/não parece um token/);
        expect(never.get).not.toHaveBeenCalled();
      }
    }
    const ok = fakeHttp({ get: vi.fn().mockResolvedValue({ data: { name: "Página" } }) });
    expect((await verifyChannel("messenger", { accessToken: "123456|abc-DEF_9.z" }, ok)).ok).toBe(true);
  });

  it("nenhuma das três chamadas segue redirecionamento", async () => {
    const get = vi.fn().mockResolvedValue({ data: { name: "x" } });
    const post = vi.fn().mockResolvedValue({ data: { result: { first_name: "x" } } });
    const http = fakeHttp({ get, post });
    await verifyChannel("telegram", { botToken: TG }, http);
    await verifyChannel("whatsapp_cloud", { phoneNumberId: "123456789", accessToken: "EAAFICTICIO" }, http);
    await verifyChannel("messenger", { accessToken: "EAAFICTICIO" }, http);
    expect(post.mock.calls[0][2].maxRedirects).toBe(0);
    expect(get.mock.calls.map(c => c[1].maxRedirects)).toEqual([0, 0]);
  });

  it("canal sem conferência automática é erro de pedido", async () => {
    await expect(verifyChannel("webchat", {})).rejects.toMatchObject({ message: "ERR_CHANNEL_NOT_VERIFIABLE" });
  });
});
