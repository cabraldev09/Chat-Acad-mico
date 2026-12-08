import { beforeEach, describe, expect, it, vi } from "vitest";

// ---- "Tentar de novo" on a failed bubble: only a failed message of the team, inside the 24 hours on the official channels, once per message
const { msgFind, ticketFind, outFind, lastIn, enqueue, assertAccess, fileExists } = vi.hoisted(() => ({
  msgFind: vi.fn(),
  ticketFind: vi.fn(),
  outFind: vi.fn(),
  lastIn: vi.fn(),
  enqueue: vi.fn(),
  assertAccess: vi.fn(),
  fileExists: vi.fn()
}));
vi.mock("../../src/models/Message", () => ({ default: { findByPk: msgFind } }));
vi.mock("../../src/models/Ticket", () => ({ default: { findByPk: ticketFind } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: {} }));
vi.mock("../../src/models/OutboundMessage", () => ({ default: { findOne: outFind } }));
vi.mock("../../src/services/OutboundServices/LastInbound", () => ({ lastInboundAt: lastIn }));
vi.mock("../../src/services/MessageServices/OutboundService", () => ({ enqueueOutbound: enqueue }));
vi.mock("../../src/middleware/canAccessTicket", () => ({ assertTicketAccess: assertAccess }));
vi.mock("fs", async (orig) => {
  const real: any = await orig();
  return { ...real, default: { ...real, existsSync: fileExists, statSync: () => ({ size: 10 }) }, existsSync: fileExists, statSync: () => ({ size: 10 }) };
});

import { retryFailedMessage } from "../../src/services/MessageServices/RetryMessage";

const failed = (over: any = {}) => ({ id: "wamid.1", ticketId: 7, fromMe: true, ack: -1, isDeleted: false, mediaType: "chat", body: "Olá, tudo bem?", getDataValue: () => null, ...over });
const ticketOn = (channel: string) => ({ id: 7, contactId: 3, whatsappId: 2, whatsapp: { id: 2, channel } });

beforeEach(() => {
  [msgFind, ticketFind, outFind, lastIn, enqueue, assertAccess, fileExists].forEach(f => f.mockReset());
  outFind.mockResolvedValue(null);
  enqueue.mockResolvedValue({ row: { id: 50 }, duplicate: false });
});

describe("reenviar mensagem com falha", () => {
  it("só quem pode enviar na conversa: a checagem de envio vem antes de tudo", async () => {
    msgFind.mockResolvedValue(failed());
    assertAccess.mockRejectedValue(Object.assign(new Error("ERR_TICKET_OWNED_BY_OTHER"), { statusCode: 403 }));
    await expect(retryFailedMessage({ user: { id: 1 } } as any, "wamid.1")).rejects.toMatchObject({ message: "ERR_TICKET_OWNED_BY_OTHER" });
    expect(assertAccess).toHaveBeenCalledWith(expect.anything(), 7, "send");
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("recusa mensagem que não falhou ou que veio do contato", async () => {
    msgFind.mockResolvedValue(failed({ ack: 2 }));
    await expect(retryFailedMessage({ user: { id: 1 } } as any, "wamid.1")).rejects.toMatchObject({ message: "ERR_RETRY_NOT_FAILED" });
    msgFind.mockResolvedValue(failed({ fromMe: false }));
    await expect(retryFailedMessage({ user: { id: 1 } } as any, "wamid.1")).rejects.toMatchObject({ message: "ERR_RETRY_NOT_FAILED" });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("WhatsApp oficial fora das 24 horas: recusa e pede um modelo", async () => {
    msgFind.mockResolvedValue(failed());
    ticketFind.mockResolvedValue(ticketOn("whatsapp_cloud"));
    lastIn.mockResolvedValue(new Date(Date.now() - 25 * 3600000));
    await expect(retryFailedMessage({ user: { id: 1 } } as any, "wamid.1")).rejects.toMatchObject({ message: "ERR_RETRY_USE_TEMPLATE" });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("WhatsApp oficial dentro das 24 horas: envia de novo o mesmo texto pelo caminho de sempre, com chave própria", async () => {
    msgFind.mockResolvedValue(failed());
    ticketFind.mockResolvedValue(ticketOn("whatsapp_cloud"));
    lastIn.mockResolvedValue(new Date(Date.now() - 3600000));
    const out = await retryFailedMessage({ user: { id: 4 } } as any, "wamid.1");
    expect(out.row.id).toBe(50);
    expect(enqueue).toHaveBeenCalledWith({ ticketId: 7, userId: 4, clientKey: "retry:wamid.1", body: "Olá, tudo bem?" });
  });

  it("WhatsApp por QR Code não tem janela", async () => {
    msgFind.mockResolvedValue(failed());
    ticketFind.mockResolvedValue(ticketOn("whatsapp"));
    await retryFailedMessage({ user: { id: 4 } } as any, "wamid.1");
    expect(lastIn).not.toHaveBeenCalled();
    expect(enqueue).toHaveBeenCalled();
  });

  it("a mesma falha não é reenviada duas vezes", async () => {
    msgFind.mockResolvedValue(failed());
    ticketFind.mockResolvedValue(ticketOn("whatsapp"));
    outFind.mockResolvedValue({ id: 49 });
    await expect(retryFailedMessage({ user: { id: 4 } } as any, "wamid.1")).rejects.toMatchObject({ message: "ERR_RETRY_ALREADY_DONE" });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("arquivo: vai de novo o mesmo arquivo; sem o arquivo no servidor, recusa", async () => {
    msgFind.mockResolvedValue(failed({ mediaType: "image", body: "📷 Imagem", getDataValue: (k: string) => (k === "mediaUrl" ? "foto~abcde.jpg" : null) }));
    ticketFind.mockResolvedValue(ticketOn("whatsapp"));
    fileExists.mockReturnValue(true);
    await retryFailedMessage({ user: { id: 4 } } as any, "wamid.1");
    const arg = enqueue.mock.calls[0][0];
    expect(arg.medias).toHaveLength(1);
    expect(arg.medias[0]).toMatchObject({ filename: "foto~abcde.jpg", mimetype: "image/jpeg", caption: "" });
    fileExists.mockReturnValue(false);
    await expect(retryFailedMessage({ user: { id: 4 } } as any, "wamid.1")).rejects.toMatchObject({ message: "ERR_RETRY_MEDIA_GONE" });
  });
});
