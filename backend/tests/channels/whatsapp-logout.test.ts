import { describe, expect, it } from "vitest";

import { safeLogout } from "../../src/providers/WhatsApp/SafeLogout";

describe("desconectar um número por QR Code", () => {
  it("a saída do WhatsApp Web que quebra não impede de desconectar (antes: erro interno e o número continuava ligado)", async () => {
    let cleaned = 0;
    const logs: string[] = [];
    const broken = { logout: async () => { throw new TypeError("this.pupBrowser.isConnected is not a function"); } };
    await expect(safeLogout(broken, async () => { cleaned += 1; }, m => logs.push(m))).resolves.toBeUndefined();
    expect(cleaned).toBe(1);
    expect(logs[0]).toMatch(/isConnected/);
  });
  it("uma saída que não responde também termina, e sem sessão aberta só limpa", async () => {
    let cleaned = 0;
    await safeLogout({ logout: () => new Promise(() => undefined) }, async () => { cleaned += 1; }, () => undefined, 30);
    await safeLogout(null, async () => { cleaned += 1; });
    expect(cleaned).toBe(2);
  });
  it("a saída que funciona também limpa", async () => {
    let order: string[] = [];
    await safeLogout({ logout: async () => { order.push("logout"); } }, async () => { order.push("cleanup"); });
    expect(order).toEqual(["logout", "cleanup"]);
  });
  it("pede ao WhatsApp para tirar o aparelho e espera a confirmação antes de fechar (antes: o celular continuava mostrando conectado)", async () => {
    const { unlinkDevice } = await import("../../src/providers/WhatsApp/SafeLogout");
    const calls: string[] = [];
    const states = ["CONNECTED", "CONNECTED", "UNPAIRED"];
    const page = { evaluate: async (fn: () => any) => { const src = String(fn); if (/triggerLogout/.test(src)) { calls.push("logout"); return undefined; } calls.push("state"); return states.shift(); } };
    await expect(unlinkDevice(page, async () => undefined)).resolves.toBe(true);
    expect(calls).toEqual(["logout", "state", "state", "state"]);
    // the page goes back to the QR Code (context destroyed): also out
    let n = 0;
    const reloading = { evaluate: async () => { n += 1; if (n > 1) throw new Error("Execution context was destroyed"); } };
    await expect(unlinkDevice(reloading, async () => undefined)).resolves.toBe(true);
    // WhatsApp never confirms: gives up after the tries
    const stuck = { evaluate: async () => "CONNECTED" };
    await expect(unlinkDevice(stuck, async () => undefined, 3)).resolves.toBe(false);
    await expect(unlinkDevice(null)).resolves.toBe(false);
  });
});
