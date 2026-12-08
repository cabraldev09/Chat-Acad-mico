import { beforeEach, describe, expect, it, vi } from "vitest";

// ---- who blocks: the management (in the contacts it sees) and the attendant of a conversation of that contact
const h = vi.hoisted(() => ({ ticketCount: vi.fn(), ticketUpdate: vi.fn(), contactFind: vi.fn(), emit: vi.fn() }));
vi.mock("../../src/models/Ticket", () => ({ default: { count: h.ticketCount, update: h.ticketUpdate } }));
vi.mock("../../src/models/Contact", () => ({ default: { findByPk: h.contactFind } }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: h.emit }) }));

import { assertMayBlock, setContactBlocked } from "../../src/services/ContactServices/BlockContact";

const req = (role: string, id = 5) => ({ user: { id, role, profile: role === "admin" ? "admin" : "user" } }) as any;

beforeEach(() => Object.values(h).forEach(f => f.mockReset()));

describe("quem bloqueia um contato", () => {
  it("administração e coordenação podem", async () => {
    await expect(assertMayBlock(req("admin"), 3)).resolves.toBeUndefined();
    await expect(assertMayBlock(req("coordenacao"), 3)).resolves.toBeUndefined();
    expect(h.ticketCount).not.toHaveBeenCalled();
  });

  it("o atendente da conversa do contato pode; outro atendente não", async () => {
    h.ticketCount.mockResolvedValueOnce(1);
    await expect(assertMayBlock(req("consultor", 5), 3)).resolves.toBeUndefined();
    expect(h.ticketCount.mock.calls[0][0].where).toMatchObject({ contactId: 3, userId: 5 });
    h.ticketCount.mockResolvedValueOnce(0);
    await expect(assertMayBlock(req("tutor", 6), 3)).rejects.toMatchObject({ message: "ERR_NO_PERMISSION", statusCode: 403 });
  });

  it("bloquear grava quem e quando, tira a conversa da caixa e desliga a IA; desbloquear limpa", async () => {
    const contact: any = { id: 3, isGroup: false, set: vi.fn(function (this: any, v: any) { Object.assign(contact, v); }), save: vi.fn() };
    h.contactFind.mockResolvedValue(contact);
    await setContactBlocked(3, true, 9);
    expect(contact.blockedBy).toBe(9);
    expect(contact.blockedAt).toBeInstanceOf(Date);
    expect(h.ticketUpdate).toHaveBeenCalledWith(expect.objectContaining({ aiActive: false }), expect.objectContaining({ where: expect.objectContaining({ contactId: 3 }) }));
    await setContactBlocked(3, false, 9);
    expect(contact.blockedAt).toBeNull();
    expect(contact.blockedBy).toBeNull();
  });

  it("grupo não se bloqueia", async () => {
    h.contactFind.mockResolvedValue({ id: 4, isGroup: true });
    await expect(setContactBlocked(4, true, 9)).rejects.toMatchObject({ message: "ERR_CONTACT_BLOCK_GROUP" });
  });
});
