// "desconectar" a number by QR Code: asks WhatsApp to drop the device, but never depends on it. whatsapp-web.js' logout breaks on its own
// (it calls pupBrowser.isConnected, which the puppeteer installed no longer has; a page already detached throws "detached Frame") or
// hangs; whatever happens, the cleanup runs (close the browser, put the saved login aside, mark the number disconnected).
export const safeLogout = async (
  wbot: { logout: () => Promise<any> } | null,
  cleanup: () => Promise<void>,
  log: (m: string) => void = () => undefined,
  timeoutMs = 20000
): Promise<void> => {
  if (wbot) {
    try {
      await Promise.race([
        Promise.resolve().then(() => wbot.logout()),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs))
      ]);
    } catch (err) {
      log(`a saída pelo WhatsApp Web falhou (${(err as Error).message}); o navegador é fechado e o login salvo posto de lado`);
    }
  }
  await cleanup();
};

// The logout of whatsapp-web.js asks WhatsApp Web to unlink the device and closes the browser right away: the request often has not
// reached WhatsApp yet, so the phone keeps showing the device as connected. Here the unlink is asked and the page is watched until
// WhatsApp Web says the device is no longer paired (or the page goes to the login, which also means it is out), at most ~6 s.
type PageLike = { evaluate: (fn: () => any) => Promise<any> };
export const unlinkDevice = async (
  page: PageLike | null | undefined,
  wait: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms)),
  tries = 24
): Promise<boolean> => {
  if (!page) return false;
  await page.evaluate(() => (window as any).require("WAWebBackendEventBus").BackendEventBus.triggerLogout());
  for (let i = 0; i < tries; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await wait(250);
    let state: string | null;
    try {
      // eslint-disable-next-line no-await-in-loop
      state = await page.evaluate(() => {
        try { return (window as any).require("WAWebBackendEventBus").BackendEventBus.socketState || null; } catch (e) { return null; }
      });
    } catch (err) {
      // the page reloaded (WhatsApp Web goes back to the QR Code after the logout): the device is out
      return true;
    }
    if (state && /UNPAIRED/.test(state)) return true;
  }
  return false;
};
