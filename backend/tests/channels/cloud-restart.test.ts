import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Depois de um reinício, o número oficial que não obteve resposta da Meta volta sozinho (dados fictícios)
const rows = new Map<number, any>();
vi.mock("../../src/models/Whatsapp", () => ({ default: { findAll: async () => [...rows.values()], findByPk: async (id: number) => rows.get(id) || null } }));
vi.mock("../../src/channels/types", () => ({ getConfig: (w: any) => w.cfg }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: () => undefined }) }));
vi.mock("../../src/channels/meta", () => ({ GRAPH: "https://graph.test" }));
const get = vi.fn();
vi.mock("axios", () => ({ default: { get: (...a: any[]) => get(...a) } }));

import { CLOUD_RETRY_MS, checkCloudConnection } from "../../src/workers/CloudHealth";

const conn = (id: number) => {
  const w = { id, channel: "whatsapp_cloud", status: "OPENING", statusNote: null, session: "", cfg: { phoneNumberId: "111", accessToken: "tok" }, update: async function (this: any, v: any) { Object.assign(this, v); } };
  rows.set(id, w);
  return w as any;
};
const offline = () => get.mockRejectedValue(new Error("getaddrinfo EAI_AGAIN"));
const online = () => get.mockResolvedValue({ data: { display_phone_number: "+55 69 3000-0000", quality_rating: "GREEN" } });

beforeEach(() => { vi.useFakeTimers(); get.mockReset(); rows.clear(); });
afterEach(() => { vi.useRealTimers(); });

describe("número oficial depois de um reinício sem resposta da Meta", () => {
  it("tenta de novo sozinho com esperas crescentes e volta conectado, sem clique", async () => {
    expect(CLOUD_RETRY_MS).toEqual([...CLOUD_RETRY_MS].sort((a, b) => a - b));
    const w = conn(1);
    offline();
    expect(await checkCloudConnection(w, true)).toBe("DISCONNECTED");
    expect(w.statusNote).toContain("tenta de novo sozinho");
    await vi.advanceTimersByTimeAsync(CLOUD_RETRY_MS[0]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(w.status).toBe("DISCONNECTED");
    await vi.advanceTimersByTimeAsync(CLOUD_RETRY_MS[1] - 1000);
    expect(get).toHaveBeenCalledTimes(2);
    online();
    await vi.advanceTimersByTimeAsync(1000);
    expect(w.status).toBe("CONNECTED");
    const calls = get.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3600000);
    expect(get.mock.calls.length).toBe(calls);
  });

  it("para de insistir quando a Meta recusa o token (aí o motivo aparece) e não mexe em conexão excluída", async () => {
    const w = conn(2);
    offline();
    await checkCloudConnection(w, true);
    get.mockRejectedValue({ response: { status: 401, data: { error: { code: 190, message: "Session has expired" } } } });
    await vi.advanceTimersByTimeAsync(CLOUD_RETRY_MS[0]);
    expect(w.statusNote).toContain("expirou");
    const calls = get.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3600000);
    expect(get.mock.calls.length).toBe(calls);

    const gone = conn(3);
    offline();
    await checkCloudConnection(gone, true);
    rows.delete(3);
    const before = get.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3600000);
    expect(get.mock.calls.length).toBe(before);
  });

  it("depois da última espera quem continua é a conferência de 10 minutos", async () => {
    const w = conn(4);
    offline();
    await checkCloudConnection(w, true);
    await vi.advanceTimersByTimeAsync(CLOUD_RETRY_MS.reduce((a, b) => a + b, 0) + 3600000);
    expect(get).toHaveBeenCalledTimes(1 + CLOUD_RETRY_MS.length);
  });
});
