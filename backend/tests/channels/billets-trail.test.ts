import { beforeEach, describe, expect, it, vi } from "vitest";

// ESP-024 C.3 (critério 43): the trail. One line for each change of a field of state: field, from, to, who or which origin, why, when.
const h = vi.hoisted(() => ({ rows: [] as any[] }));
vi.mock("../../src/models/BilletEvent", () => ({ default: { create: vi.fn(async (row: any) => { h.rows.push(row); return row; }) } }));
vi.mock("../../src/models/Billet", () => ({ default: {} }));
vi.mock("../../src/models/BilletAccessLog", () => ({ default: { create: vi.fn(async (row: any) => { h.rows.push({ log: row }); return row; }) } }));
vi.mock("../../src/models/BilletSend", () => ({ default: {} }));
vi.mock("../../src/models/Setting", () => ({ default: {} }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, f = "") => f), setSetting: vi.fn() }));

import { holidaysOf, logAccess, recordEvent } from "../../src/services/BilletServices/Status";

beforeEach(() => { h.rows.length = 0; });

describe("trilha do boleto (BilletEvents)", () => {
  it("uma linha por mudança, com campo, de, para, quem, origem, motivo e hora", async () => {
    const at = new Date("2027-03-12T15:00:00Z");
    await recordEvent(21, "payStatus", "nao_verificado", "pago", 1, "manual", "Pagamento conferido no banco", at);
    expect(h.rows).toEqual([{ billetId: 21, field: "payStatus", fromValue: "nao_verificado", toValue: "pago", actorId: 1, origin: "manual", reason: "Pagamento conferido no banco", at }]);
  });
  it("valores vazios ficam nulos; o motivo e os valores têm tamanho máximo", async () => {
    await recordEvent(5, "canceledAt", null, "2027-03-12", null, "sistema", null);
    expect(h.rows[0]).toMatchObject({ fromValue: null, toValue: "2027-03-12", actorId: null, origin: "sistema", reason: null });
    await recordEvent(5, "claim", undefined, "x".repeat(100), 3, "manual", "m".repeat(400));
    expect(h.rows[1].toValue.length).toBe(60);
    expect(h.rows[1].reason.length).toBe(300);
    expect(h.rows[1].fromValue).toBeNull();
  });
});

describe("registro de acesso ao PDF (BilletAccessLog)", () => {
  it("grava boleto, usuário, papel, rota e ação, só ids; um \"viewed\" marca a requisição como registrada", async () => {
    const req: any = { user: { id: 7, role: "coordenacao", profile: "user" } };
    await logAccess(req, 21, "items/pdf", "viewed");
    expect(h.rows[0].log).toMatchObject({ billetId: 21, userId: 7, role: "coordenacao", route: "items/pdf", action: "viewed", channel: null });
    expect(Object.keys(h.rows[0].log).sort()).toEqual(["action", "at", "billetId", "channel", "role", "route", "userId"]);
    expect(req.billetAccessLogged).toBe(true);
  });
  it("o administrador, o tutor e o consultor entram com o papel que o servidor lê", async () => {
    await logAccess({ user: { id: 1, role: "consultor", profile: "admin" } } as any, null, "messages/billet-pdf", "denied");
    await logAccess({ user: { id: 2, role: "academico", profile: "user" } } as any, null, "messages/billet-pdf", "denied");
    expect(h.rows.map(r => r.log.role)).toEqual(["admin", "tutor"]);
  });
});

describe("feriados do polo (B.5)", () => {
  it("vazia por padrão: só fim de semana", async () => { expect(await holidaysOf(3)).toEqual([]); });
});
