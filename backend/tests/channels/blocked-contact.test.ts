import { beforeEach, describe, expect, it, vi } from "vitest";

// ---- a blocked contact (spam): what the person sends is kept, but nothing reacts to it: no notice, no robot, no AI, no new conversation
const h = vi.hoisted(() => ({
  contactFindOne: vi.fn(),
  ticketFindOne: vi.fn(),
  msgFindByPk: vi.fn(),
  msgUpsert: vi.fn(),
  findOrCreate: vi.fn(),
  runAutomation: vi.fn(),
  createMessage: vi.fn(),
  createLive: vi.fn(),
  emit: vi.fn(),
  note: vi.fn()
}));
vi.mock("../../src/models/Contact", () => ({ default: { findOne: h.contactFindOne, create: vi.fn() } }));
vi.mock("../../src/models/Ticket", () => ({ default: { findOne: h.ticketFindOne } }));
vi.mock("../../src/models/Message", () => ({ default: { findByPk: h.msgFindByPk, upsert: h.msgUpsert } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: {} }));
vi.mock("../../src/services/TicketServices/FindOrCreateTicketService", () => ({ default: h.findOrCreate }));
vi.mock("../../src/services/AutomationServices/RunInboundAutomation", () => ({ default: h.runAutomation }));
vi.mock("../../src/services/MessageServices/CreateMessageService", () => ({ default: h.createMessage }));
vi.mock("../../src/services/TicketServices/LiveTicket", () => ({ createLiveTicket: h.createLive }));
vi.mock("../../src/services/AutomationServices/AutomationTrace", () => ({ noteAutomation: h.note }));
vi.mock("../../src/services/SafetyServices/OptOut", () => ({ default: vi.fn(async () => false) }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: h.emit, to: () => ({ emit: h.emit, to: () => ({ emit: h.emit }) }) }) }));
vi.mock("../../src/workers/ProfilePicSync", () => ({ pictureSoon: vi.fn() }));

import HandleChannelMessage from "../../src/services/InboundServices/HandleChannelMessage";
import { checkCampaignSend } from "../../src/services/SafetyServices/SendGuard";

const whatsapp = { id: 2, channel: "whatsapp_cloud" } as any;
const blocked = { id: 3, number: "5511999990000", name: "Spam", blockedAt: new Date("2026-12-01T10:00:00Z"), getDataValue: () => "x.jpg", update: vi.fn() };

beforeEach(() => {
  Object.values(h).forEach(f => f.mockReset());
  h.msgFindByPk.mockResolvedValue(null);
});

describe("contato bloqueado", () => {
  it("a mensagem fica guardada na conversa que já existe, sem reabrir, sem aviso, sem robô e sem IA", async () => {
    h.contactFindOne.mockResolvedValue(blocked);
    const ticket = { id: 40, contactId: 3, whatsappId: 2, status: "closed" };
    h.ticketFindOne.mockResolvedValue(ticket);
    const out = await HandleChannelMessage({ whatsapp, contactNumber: blocked.number, contactName: "Spam", messageId: "wamid.9", body: "promoção imperdível" });
    expect(out).toBeNull();
    expect(h.findOrCreate).not.toHaveBeenCalled();
    expect(h.runAutomation).not.toHaveBeenCalled();
    expect(h.createMessage).not.toHaveBeenCalled();
    expect(h.emit).not.toHaveBeenCalled();
    expect(h.msgUpsert).toHaveBeenCalledWith(expect.objectContaining({ id: "wamid.9", ticketId: 40, contactId: 3, fromMe: false, read: true, body: "promoção imperdível" }));
  });

  it("sem conversa nenhuma: guarda numa conversa já encerrada, que não aparece na caixa de entrada", async () => {
    h.contactFindOne.mockResolvedValue(blocked);
    h.ticketFindOne.mockResolvedValue(null);
    h.createLive.mockResolvedValue({ id: 41 });
    await HandleChannelMessage({ whatsapp, contactNumber: blocked.number, contactName: "Spam", messageId: "wamid.10", body: "oi" });
    expect(h.createLive).toHaveBeenCalledWith(expect.objectContaining({ contactId: 3, whatsappId: 2, status: "closed", unreadMessages: 0 }));
    expect(h.msgUpsert).toHaveBeenCalledWith(expect.objectContaining({ ticketId: 41 }));
    expect(h.findOrCreate).not.toHaveBeenCalled();
    expect(h.runAutomation).not.toHaveBeenCalled();
  });

  it("um contato que não está bloqueado segue o caminho normal", async () => {
    h.contactFindOne.mockResolvedValue({ ...blocked, blockedAt: null });
    h.ticketFindOne.mockResolvedValue(null);
    h.findOrCreate.mockResolvedValue({ id: 42, update: vi.fn() });
    h.createMessage.mockResolvedValue({ id: "wamid.11" });
    await HandleChannelMessage({ whatsapp, contactNumber: blocked.number, contactName: "Ana", messageId: "wamid.11", body: "oi" });
    expect(h.findOrCreate).toHaveBeenCalled();
    expect(h.runAutomation).toHaveBeenCalled();
    expect(h.msgUpsert).not.toHaveBeenCalled();
  });

  it("campanhas pulam o contato bloqueado, mesmo com consentimento", async () => {
    const block = await checkCampaignSend({ id: 2, channel: "whatsapp_cloud" } as any, { id: 3, optOut: false, consentAt: new Date(), blockedAt: new Date() } as any);
    expect(block).toMatchObject({ kind: "contact" });
    expect(block!.reason).toMatch(/bloqueado/i);
  });
});
