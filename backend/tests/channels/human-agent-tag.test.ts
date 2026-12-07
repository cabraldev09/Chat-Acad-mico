import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ delivery: null as any, setting: "false", lastInbound: null as Date | null, channel: "instagram" }));

vi.mock("../../src/database", () => ({ default: { getDialect: () => "sqlite", transaction: async (cb: any) => cb({}), query: vi.fn() } }));
vi.mock("../../src/models/Contact", () => ({ default: { findByPk: async () => ({ id: 7, optOut: false, number: "ig_77" }) } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: async () => ({ id: 8, channel: state.channel }) } }));
vi.mock("../../src/models/Ticket", () => ({ default: {} }));
vi.mock("../../src/models/Message", () => ({ default: {} }));
vi.mock("../../src/models/OutboundDelivery", () => ({
  default: {
    findOne: async () => null,
    create: async (values: any) => { state.delivery = { ...values, update: async (p: any) => Object.assign(state.delivery, p) }; return state.delivery; },
    count: async () => 0,
    sum: async () => 0
  }
}));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (key: string, def: string) => (key === "outbound_meta_human_agent" ? state.setting : def === undefined ? "0" : key.startsWith("outbound_daily") || key.startsWith("outbound_monthly") ? "0" : def) }));
vi.mock("../../src/helpers/AppTime", () => ({ dayBounds: () => ({ start: new Date(0), end: new Date() }), monthStartApp: () => new Date(0) }));
vi.mock("../../src/services/AutomationServices/BusinessHours", () => ({ isWithinBusinessHours: () => true }));
vi.mock("../../src/services/OutboundServices/LastInbound", () => ({ lastInboundAt: async () => state.lastInbound }));
vi.mock("../../src/services/ChannelServices/MetaRates", () => ({ estimateSendUsd: () => 0 }));
// the Send API of the Meta is simulated
const post = vi.fn();
vi.mock("axios", () => ({ default: { post: (...a: any[]) => post(...a), get: vi.fn() } }));
vi.mock("../../src/services/CommercialServices/Detect", () => ({}));
vi.mock("../../src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { deliver } from "../../src/services/OutboundServices/Deliver";
import { inHumanAgentWindow } from "../../src/helpers/HumanAgentTag";
import { instagram } from "../../src/channels/meta";

const HOUR = 3600000;
const ticket: any = { id: 1, contactId: 7, whatsappId: 8 };
const conn: any = { id: 8, channel: "instagram", config: JSON.stringify({ accessToken: "tok", mode: "oauth" }) };
const sendText = () => instagram.sendText(conn, { id: 7, number: "ig_77" } as any, "Oi, aqui é a Ana da equipe");

describe("etiqueta HUMAN_AGENT (Instagram e Messenger, desligada por padrão)", () => {
  beforeEach(() => {
    post.mockReset(); post.mockResolvedValue({ data: { message_id: "mid.1" } });
    state.setting = "false"; state.channel = "instagram"; state.lastInbound = new Date(Date.now() - 3 * 24 * HOUR);
  });

  it("janela: depois das 24 horas e até 7 dias, só Instagram e Messenger", () => {
    const now = Date.now();
    expect(inHumanAgentWindow("instagram", new Date(now - 2 * HOUR), now)).toBe(false);
    expect(inHumanAgentWindow("instagram", new Date(now - 30 * HOUR), now)).toBe(true);
    expect(inHumanAgentWindow("messenger", new Date(now - 6 * 24 * HOUR), now)).toBe(true);
    expect(inHumanAgentWindow("instagram", new Date(now - 8 * 24 * HOUR), now)).toBe(false);
    expect(inHumanAgentWindow("whatsapp_cloud", new Date(now - 30 * HOUR), now)).toBe(false);
    expect(inHumanAgentWindow("instagram", null, now)).toBe(false);
  });

  it("desligada: fora das 24 horas o envio é recusado, como antes", async () => {
    await expect(deliver(ticket, { byHuman: true }, sendText)).rejects.toMatchObject({ message: "ERR_MESSAGING_WINDOW_CLOSED" });
    expect(post).not.toHaveBeenCalled();
  });

  it("ligada: a resposta de uma pessoa sai com MESSAGE_TAG e HUMAN_AGENT", async () => {
    state.setting = "true";
    await deliver(ticket, { byHuman: true }, sendText);
    expect(post.mock.calls[0][1]).toMatchObject({ messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT", message: { text: "Oi, aqui é a Ana da equipe" } });
  });

  it("ligada, mas automático (IA, fluxo, campanha) ou sem autor: recusado", async () => {
    state.setting = "true";
    await expect(deliver(ticket, { byHuman: true, automated: true }, sendText)).rejects.toMatchObject({ message: "ERR_MESSAGING_WINDOW_CLOSED" });
    await expect(deliver(ticket, {}, sendText)).rejects.toMatchObject({ message: "ERR_MESSAGING_WINDOW_CLOSED" });
    expect(post).not.toHaveBeenCalled();
  });

  it("ligada, mas passou de 7 dias, ou WhatsApp oficial: recusado", async () => {
    state.setting = "true";
    state.lastInbound = new Date(Date.now() - 8 * 24 * HOUR);
    await expect(deliver(ticket, { byHuman: true }, sendText)).rejects.toMatchObject({ message: "ERR_MESSAGING_WINDOW_CLOSED" });
    state.lastInbound = new Date(Date.now() - 30 * HOUR);
    state.channel = "whatsapp_cloud";
    await expect(deliver(ticket, { byHuman: true }, sendText)).rejects.toMatchObject({ message: "ERR_MESSAGING_WINDOW_CLOSED" });
  });

  it("dentro das 24 horas: resposta comum, sem etiqueta", async () => {
    state.setting = "true";
    state.lastInbound = new Date(Date.now() - HOUR);
    await deliver(ticket, { byHuman: true }, sendText);
    expect(post.mock.calls[0][1].messaging_type).toBe("RESPONSE");
    expect(post.mock.calls[0][1].tag).toBeUndefined();
  });
});
