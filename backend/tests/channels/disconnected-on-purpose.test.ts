import { beforeEach, describe, expect, it, vi } from "vitest";

// Conexão desligada por uma pessoa: fica registrado quem e quando, e nada a religa sozinho (dados fictícios)
const state = vi.hoisted(() => ({ rows: [] as any[], started: [] as number[], get: null as any }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findAll: async () => state.rows, findByPk: async (id: any) => state.rows.find(r => r.id === Number(id)) || null } }));
vi.mock("../../src/models/User", () => ({ default: { findByPk: async () => ({ name: "Pessoa Exemplo" }) } }));
vi.mock("../../src/channels/types", () => ({ getConfig: (w: any) => w.cfg }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: () => undefined }) }));
vi.mock("../../src/channels/meta", () => ({ GRAPH: "https://graph.test" }));
vi.mock("axios", () => ({ default: { get: (...a: any[]) => state.get(...a) } }));
vi.mock("../../src/services/WhatsappService/ListWhatsAppsService", () => ({ default: async () => state.rows }));
vi.mock("../../src/services/WhatsappService/ShowWhatsAppService", () => ({ default: async (id: any) => state.rows.find(r => r.id === Number(id)) }));
vi.mock("../../src/services/WhatsappService/UpdateWhatsAppService", () => ({ default: async () => ({}) }));
vi.mock("../../src/services/WbotServices/StartWhatsAppSession", () => ({ StartWhatsAppSession: async (w: any) => { state.started.push(w.id); } }));
vi.mock("../../src/internal/Bridge", () => ({ stopChannel: async () => undefined }));
vi.mock("../../src/providers/WhatsApp", () => ({ whatsappProvider: { logout: async () => undefined } }));
vi.mock("../../src/services/BilletServices/QrQueue", () => ({ beforeDisconnect: async () => undefined }));

import WhatsAppSessionController from "../../src/controllers/WhatsAppSessionController";
import { StartAllWhatsAppsSessions } from "../../src/services/WbotServices/StartAllWhatsAppsSessions";
import { runCloudHealthOnce } from "../../src/workers/CloudHealth";

const row = (id: number, channel: string, extra: any = {}) => ({
  id, channel, name: `Canal ${id}`, status: "CONNECTED", statusNote: "antigo", cfg: { phoneNumberId: "111", accessToken: "tok" },
  update: async function (this: any, v: any) { Object.assign(this, v); }, ...extra
});
const answer = () => { const res: any = { status: () => res, json: () => res }; return res; };

beforeEach(() => { state.rows = []; state.started = []; state.get = vi.fn().mockResolvedValue({ data: { display_phone_number: "+55 69 3000-0000" } }); });

describe("desconectada de propósito", () => {
  it("desconectar grava quem e quando, no oficial e no QR Code, sem o motivo antigo", async () => {
    for (const channel of ["whatsapp_cloud", "whatsapp"]) {
      state.rows = [row(1, channel)];
      await WhatsAppSessionController.remove({ params: { whatsappId: "1" }, user: { id: 9 } } as any, answer());
      expect(state.rows[0]).toMatchObject({ status: "DISCONNECTED", statusNote: null, disconnectedByName: "Pessoa Exemplo" });
      expect(state.rows[0].disconnectedAt).toBeInstanceOf(Date);
    }
  });

  it("a conferência de 10 minutos e o reinício do servidor não a religam", async () => {
    const off = row(2, "whatsapp_cloud", { status: "DISCONNECTED", disconnectedAt: new Date() });
    state.rows = [off];
    await runCloudHealthOnce();
    expect(state.get).not.toHaveBeenCalled();
    expect(off.status).toBe("DISCONNECTED");
    state.rows = [off, row(3, "whatsapp_cloud"), row(4, "telegram", { disconnectedAt: new Date() })];
    await StartAllWhatsAppsSessions();
    expect(state.started).toEqual([3]);
  });
});
