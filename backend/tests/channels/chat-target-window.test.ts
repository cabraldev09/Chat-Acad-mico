import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ lastInbound: null as Date | null, conns: [] as any[], tickets: [] as any[] }));

vi.mock("../../src/models/Whatsapp", () => ({ default: { findAll: async () => state.conns, findByPk: async (id: number) => state.conns.find(w => w.id === id) || null } }));
vi.mock("../../src/models/Ticket", () => ({ default: { findAll: async () => state.tickets, findOne: async () => null } }));
vi.mock("../../src/models/Contact", () => ({ default: {} }));
vi.mock("../../src/models/User", () => ({ default: { findByPk: async () => ({ id: 1, whatsappId: 1 }) } }));
vi.mock("../../src/services/TicketServices/ActivateForSending", () => ({ default: vi.fn() }));
vi.mock("../../src/services/TicketServices/CreateTicketService", () => ({ default: vi.fn() }));
vi.mock("../../src/services/OutboundServices/LastInbound", () => ({ lastInboundAt: async (_c: number, w: number) => (w === 1 ? state.lastInbound : null) }));

import { assertWindowOpen, pickConnection } from "../../src/helpers/ChatTarget";

const contact: any = { id: 5, name: "Ana", channel: "whatsapp", isGroup: false };
const cloud: any = { id: 1, name: "Oficial", channel: "whatsapp_cloud", status: "CONNECTED", ownerId: null, isDefault: true };
const qr: any = { id: 2, name: "QR", channel: "whatsapp", status: "CONNECTED", ownerId: null, isDefault: false };

describe("envio de grade e a janela de 24 h", () => {
  beforeEach(() => { state.conns = [cloud, qr]; state.tickets = []; state.lastInbound = null; });

  it("com a janela do número oficial fechada, escolhe o número de QR Code", async () => {
    expect((await pickConnection(contact, 1)).id).toBe(2);
  });

  it("com a janela aberta, mantém a preferência de sempre (o padrão)", async () => {
    state.lastInbound = new Date(Date.now() - 3600000);
    expect((await pickConnection(contact, 1)).id).toBe(1);
  });

  it("conversa no número oficial fechado: pede outro número que pode escrever", async () => {
    await expect(assertWindowOpen({ whatsappId: 1 } as any, contact, 1)).rejects.toMatchObject({ message: "ERR_CHOOSE_CONNECTION" });
  });

  it("sem outro número, recusa com a janela fechada", async () => {
    state.conns = [cloud];
    await expect(assertWindowOpen({ whatsappId: 1 } as any, contact, 1)).rejects.toMatchObject({ message: "ERR_MESSAGING_WINDOW_CLOSED" });
  });

  it("número de QR Code nunca fecha", async () => {
    await expect(assertWindowOpen({ whatsappId: 2 } as any, contact, 1)).resolves.toBeUndefined();
  });
});
