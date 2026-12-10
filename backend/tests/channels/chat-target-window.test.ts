import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  contact: { id: 7, isGroup: false, name: "Simone", channel: "whatsapp" } as any,
  connections: [] as any[],
  openTickets: [] as any[],
  lastTicket: null as any,
  user: { id: 1, whatsappId: null } as any,
  lastInbound: {} as Record<number, Date | null>,
  created: [] as any[]
}));

vi.mock("../../src/models/Contact", () => ({ default: { findByPk: async () => state.contact } }));
vi.mock("../../src/models/User", () => ({ default: { findByPk: async () => state.user } }));
vi.mock("../../src/models/Whatsapp", () => ({
  default: {
    findAll: async () => state.connections,
    findByPk: async (id: number) => state.connections.find(w => w.id === id) || null
  }
}));
vi.mock("../../src/models/Ticket", () => ({
  default: {
    findAll: async () => state.openTickets,
    findOne: async () => state.lastTicket
  }
}));
vi.mock("../../src/services/TicketServices/ActivateForSending", () => ({ default: vi.fn() }));
vi.mock("../../src/services/TicketServices/CreateTicketService", () => ({
  default: async (v: any) => { state.created.push(v); return { id: 900 + state.created.length }; }
}));
vi.mock("../../src/services/OutboundServices/LastInbound", () => ({ lastInboundAt: async (_c: number, w: number) => state.lastInbound[w] ?? null }));

import { ticketFromTargetInfo } from "../../src/helpers/ChatTarget";

const HOUR = 3600000;
const req: any = { user: { id: 1 } };
const cloud = { id: 1, name: "Oficial", channel: "whatsapp_cloud", status: "CONNECTED", ownerId: null, isDefault: true };
const qr = (id: number, extra: any = {}) => ({ id, name: `QR ${id}`, channel: "whatsapp", status: "CONNECTED", ownerId: null, isDefault: false, ...extra });

describe("grade e materiais: o número oficial fora das 24 h não é usado, o QR conectado é", () => {
  beforeEach(() => {
    state.contact = { id: 7, isGroup: false, name: "Simone", channel: "whatsapp" };
    state.connections = [cloud, qr(2)];
    state.openTickets = [];
    // the person's last conversation was in the official number
    state.lastTicket = { whatsappId: 1 };
    state.user = { id: 1, whatsappId: null };
    state.lastInbound = { 1: new Date(Date.now() - 72 * HOUR) };
    state.created = [];
  });

  it("oficial fora da janela e um QR conectado: abre no QR e avisa que trocou", async () => {
    const r = await ticketFromTargetInfo(req, { contactId: 7 }, { windowAware: true });
    expect(state.created[0].whatsappId).toBe(2);
    expect(r.fellBack).toBe(true);
    expect(r.connection?.id).toBe(2);
  });

  it("oficial dentro das 24 h: continua no oficial, sem aviso", async () => {
    state.lastInbound = { 1: new Date(Date.now() - 2 * HOUR) };
    const r = await ticketFromTargetInfo(req, { contactId: 7 }, { windowAware: true });
    expect(state.created[0].whatsappId).toBe(1);
    expect(r.fellBack).toBe(false);
  });

  it("sem a opção, o comportamento de antes continua (oficial, mesmo fora da janela)", async () => {
    const r = await ticketFromTargetInfo(req, { contactId: 7 });
    expect(state.created[0].whatsappId).toBe(1);
    expect(r.fellBack).toBe(false);
  });

  it("dois QR conectados: pergunta qual, dizendo que o oficial está fora das 24 h", async () => {
    state.connections = [cloud, qr(2), qr(3)];
    await expect(ticketFromTargetInfo(req, { contactId: 7 }, { windowAware: true })).rejects.toMatchObject({
      message: "ERR_CHOOSE_CONNECTION",
      data: { connections: [expect.objectContaining({ id: 2 }), expect.objectContaining({ id: 3 })] }
    });
  });

  it("dois QR, um deles é o meu: usa o meu", async () => {
    state.connections = [cloud, qr(2), qr(3, { ownerId: 1 })];
    const r = await ticketFromTargetInfo(req, { contactId: 7 }, { windowAware: true });
    expect(state.created[0].whatsappId).toBe(3);
    expect(r.fellBack).toBe(true);
  });

  it("nenhum QR conectado: erro claro, antes de abrir a conversa", async () => {
    state.connections = [cloud, qr(2, { status: "DISCONNECTED" })];
    await expect(ticketFromTargetInfo(req, { contactId: 7 }, { windowAware: true })).rejects.toThrow(/não há número de QR Code conectado/);
    expect(state.created).toHaveLength(0);
  });

  it("o número pedido na tela é respeitado, mesmo o oficial", async () => {
    const r = await ticketFromTargetInfo(req, { contactId: 7, whatsappId: 1 }, { windowAware: true });
    expect(state.created[0].whatsappId).toBe(1);
    expect(r.fellBack).toBe(false);
  });

  it("conversa minha aberta no oficial, fora das 24 h: segue pelo QR", async () => {
    state.openTickets = [{ id: 55, userId: 1, segment: null, whatsappId: 1, status: "open" }];
    const r = await ticketFromTargetInfo(req, { contactId: 7 }, { windowAware: true });
    expect(state.created[0].whatsappId).toBe(2);
    expect(r.ticketId).not.toBe(55);
    expect(r.fellBack).toBe(true);
  });

  it("conversa minha aberta no oficial, dentro das 24 h: usa a que já existe", async () => {
    state.lastInbound = { 1: new Date(Date.now() - HOUR) };
    state.openTickets = [{ id: 55, userId: 1, segment: null, whatsappId: 1, status: "open" }];
    const r = await ticketFromTargetInfo(req, { contactId: 7 }, { windowAware: true });
    expect(r.ticketId).toBe(55);
    expect(r.fellBack).toBe(false);
  });
});
