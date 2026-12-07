import { beforeEach, describe, expect, it, vi } from "vitest";

// Salvar a edição não religa a conexão desligada de propósito, e o nome de quem desligou só vai para a gestão (dados fictícios)
const state = vi.hoisted(() => ({ row: null as any, started: [] as number[] }));
vi.mock("../../src/services/WbotServices/StartWhatsAppSession", () => ({ StartWhatsAppSession: async (w: any) => { state.started.push(w.id); } }));
vi.mock("../../src/services/WhatsappService/UpdateWhatsAppService", () => ({ default: async () => ({ whatsapp: state.row, oldDefaultWhatsapp: null }) }));
vi.mock("../../src/services/WhatsappService/ShowWhatsAppService", () => ({ default: async () => state.row }));
vi.mock("../../src/services/WhatsappService/ListWhatsAppsService", () => ({ default: async () => [state.row] }));
vi.mock("../../src/services/WhatsappService/CreateWhatsAppService", () => ({ default: async () => ({}) }));
vi.mock("../../src/services/WhatsappService/DeleteWhatsAppService", () => ({ default: async () => undefined }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: () => undefined }) }));
vi.mock("../../src/helpers/PoloAccess", () => ({ polosOfCoordination: async () => null, connectionOwnerInPolos: async () => true, coordinationReachesConnection: async () => true }));
vi.mock("../../src/helpers/Institution", () => ({ forgetInstitutions: () => undefined }));
vi.mock("../../src/models/Whatsapp", () => ({ default: {} }));
vi.mock("../../src/models/User", () => ({ default: {} }));
vi.mock("../../src/models/Institution", () => ({ default: {} }));
vi.mock("../../src/providers/WhatsApp", () => ({ whatsappProvider: {} }));
vi.mock("../../src/internal/Bridge", () => ({ stopChannel: async () => undefined }));
vi.mock("../../src/services/SystemServices/ServerMemory", () => ({ maxQr: () => 3 }));

import { show, update } from "../../src/controllers/WhatsAppController";

const row = (extra: any = {}) => ({ id: 5, channel: "telegram", name: "Canal", ownerId: null, disconnectedAt: null, disconnectedByName: null, ...extra, toJSON() { const { toJSON, ...rest } = this as any; return rest; } });
const call = async (handler: any, user: any, body: any = {}) => {
  let sent: any;
  const res: any = { status: () => res, json: (v: any) => { sent = v; return res; } };
  await handler({ params: { whatsappId: "5" }, user, body }, res);
  return sent;
};
const ADMIN = { id: 1, profile: "admin", role: "admin" };

beforeEach(() => { state.started = []; });

describe("conexão desligada de propósito", () => {
  it("salvar a edição (com a configuração) não a religa; a ligada continua reiniciando com as credenciais novas", async () => {
    state.row = row({ disconnectedAt: new Date() });
    await call(update, ADMIN, { name: "Outro nome", config: "{}" });
    expect(state.started).toEqual([]);
    state.row = row();
    await call(update, ADMIN, { config: "{}" });
    expect(state.started).toEqual([5]);
  });

  it("o nome de quem desligou só aparece para a gestão", async () => {
    state.row = row({ disconnectedAt: new Date(), disconnectedByName: "Pessoa Exemplo" });
    expect((await call(show, ADMIN)).disconnectedByName).toBe("Pessoa Exemplo");
    expect((await call(show, { id: 2, profile: "user", role: "coordenacao" })).disconnectedByName).toBe("Pessoa Exemplo");
    for (const role of ["consultor", "tutor", "relacionamento"]) {
      const seen = await call(show, { id: 3, profile: "user", role });
      expect(seen.disconnectedByName).toBeUndefined();
      expect(seen.disconnectedAt).toBeInstanceOf(Date);
    }
  });
});
