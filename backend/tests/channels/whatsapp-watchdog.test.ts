import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => { process.env.WHATSAPP_WATCHDOG_GRACE_MS = "0"; delete process.env.SKIP_WHATSAPP_SESSIONS; });
const rows: any[] = [];
const started: number[] = [];
const watch = { live: false, initializing: false, inGrace: false };
vi.mock("../../src/models/Whatsapp", () => ({ default: { findAll: async () => rows } }));
vi.mock("../../src/providers/WhatsApp/Implementations/wwebjs", () => ({
  reconcileStatuses: async () => undefined,
  sessionHealth: async () => [],
  sessionWatch: () => watch
}));
vi.mock("../../src/services/WbotServices/StartWhatsAppSession", () => ({ StartWhatsAppSession: async (w: any) => { started.push(w.id); } }));
vi.mock("./../../src/workers/CloudHealth", () => ({ alertAdmins: async () => true }));
vi.mock("fs", async (orig: any) => {
  const real = await orig();
  return { ...real, default: { ...real, existsSync: () => true }, existsSync: () => true };
});

import { runWhatsappWatchdogOnce } from "../../src/workers/WhatsappWatchdog";

describe("o watchdog não reabre para sempre um número que não volta", () => {
  beforeEach(() => { rows.length = 0; started.length = 0; Object.assign(watch, { live: false, initializing: false, inGrace: false }); delete process.env.SKIP_WHATSAPP_SESSIONS; });

  it("depois de 3 reaberturas sem sucesso, só tenta de novo 6 horas depois", async () => {
    const t0 = Date.now() + 60000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(t0);
    const w: any = { id: 4, name: "Sem QR", channel: "whatsapp", status: "DISCONNECTED", statusSince: new Date(t0 - 3600000), update: async () => undefined };
    rows.push(w);
    for (let i = 0; i < 6; i += 1) {
      vi.setSystemTime(t0 + i * 31 * 60000);
      // eslint-disable-next-line no-await-in-loop
      await runWhatsappWatchdogOnce();
    }
    expect(started).toEqual([4, 4, 4]);
    vi.setSystemTime(t0 + 2 * 31 * 60000 + 6 * 3600000 + 60000);
    await runWhatsappWatchdogOnce();
    expect(started).toEqual([4, 4, 4, 4]);
    vi.useRealTimers();
  });

  it("não reabre um número vivo que só mostra um estado passageiro, nem um que está na primeira sincronização", async () => {
    const t0 = Date.now() + 60000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(t0);
    rows.push({ id: 7, name: "Vivo", channel: "whatsapp", status: "OPENING", statusSince: new Date(t0 - 3600000), update: async () => undefined });
    rows.push({ id: 8, name: "Sincronizando", channel: "whatsapp", status: "CONNECTED", statusSince: new Date(t0 - 3600000), update: async () => undefined });
    Object.assign(watch, { live: true, initializing: false, inGrace: false });
    await runWhatsappWatchdogOnce();
    expect(started).toEqual([]);
    // sem sessão viva, mas na carência da primeira sincronização: também não reabre
    Object.assign(watch, { live: false, initializing: false, inGrace: true });
    rows.splice(0, 1);
    await runWhatsappWatchdogOnce();
    expect(started).toEqual([]);
    vi.useRealTimers();
  });

  it("um número que caiu com o login salvo é reaberto com esperas crescentes: 2, 10 e 30 minutos", async () => {
    const t0 = Date.now() + 48 * 3600000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(t0);
    rows.push({ id: 21, name: "Caiu", channel: "whatsapp", status: "DISCONNECTED", statusSince: new Date(t0 - 3 * 60000), update: async () => undefined });
    const at = async (min: number) => { vi.setSystemTime(t0 + min * 60000); await runWhatsappWatchdogOnce(); return started.length; };
    expect(await at(0)).toBe(1);          // 3 minutos caído: 1ª tentativa
    expect(await at(6)).toBe(1);
    expect(await at(11)).toBe(2);         // 10 minutos depois: 2ª
    expect(await at(33)).toBe(2);
    expect(await at(42)).toBe(3);         // 30 minutos depois: 3ª
    expect(await at(42 + 60)).toBe(3);    // daí em diante, a cada 6 horas
    vi.useRealTimers();
  });
});
