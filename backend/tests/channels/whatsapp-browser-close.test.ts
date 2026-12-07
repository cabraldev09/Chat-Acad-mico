import { describe, expect, it } from "vitest";

import { closeBrowserOnDisconnect, destroyOnce } from "../../src/providers/WhatsApp/Implementations/closeBrowser";

// a fake whatsapp-web.js Client: destroy() checks if the browser is still connected and then closes it, like the library does
const fakeClient = () => {
  const browser = {
    closes: 0,
    connected: true,
    isConnected() { return this.connected; },
    async close() {
      this.closes += 1;
      await new Promise(r => setTimeout(r, 5));
      this.connected = false;
    }
  };
  const client = {
    pupBrowser: browser,
    authDestroys: 0,
    async destroy() {
      if (this.pupBrowser.isConnected()) await this.pupBrowser.close();
      this.authDestroys += 1;
    }
  };
  return { client, browser };
};

describe("navegador do WhatsApp fecha uma vez ao desconectar", () => {
  it("sem a trava, dois fechamentos ao mesmo tempo fecham o navegador duas vezes (a corrida)", async () => {
    const { client, browser } = fakeClient();
    await Promise.all([client.destroy(), client.destroy()]);
    expect(browser.closes).toBe(2);
  });

  it("com a trava, a biblioteca, o aviso de desconexão e o fechamento da sessão fecham o navegador uma vez só", async () => {
    const { client, browser } = fakeClient();
    destroyOnce(client);
    // the library's own this.destroy() after a state change, the disconnected handler and closeClient of the next start
    await Promise.all([client.destroy(), closeBrowserOnDisconnect(client), client.destroy()]);
    await client.destroy();
    expect(browser.closes).toBe(1);
    expect(client.authDestroys).toBe(1);
    expect(browser.connected).toBe(false);
  });

  it("a desconexão por LOGOUT (a biblioteca não fecha nada) fecha o navegador", async () => {
    const { client, browser } = fakeClient();
    destroyOnce(client);
    await closeBrowserOnDisconnect(client);
    expect(browser.closes).toBe(1);
    expect(browser.connected).toBe(false);
  });

  it("aplicar a trava duas vezes não muda nada e um erro ao fechar não escapa do aviso de desconexão", async () => {
    const { client } = fakeClient();
    client.destroy = async () => { throw new Error("Target closed"); };
    destroyOnce(client);
    destroyOnce(client);
    await expect(closeBrowserOnDisconnect(client)).resolves.toBeUndefined();
    await expect(client.destroy()).rejects.toThrow("Target closed");
  });

  it("um navegador que não responde não prende o aviso de desconexão", async () => {
    const client = { destroy: () => new Promise<void>(() => undefined) };
    destroyOnce(client);
    const started = Date.now();
    await closeBrowserOnDisconnect(client, 20);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
