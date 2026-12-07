// Closing the Chromium of a WhatsApp number.
// whatsapp-web.js does not close the browser on every disconnection: after a "LOGOUT" it keeps the page open (and only resets the login),
// and the "disconnected" handler only closed it when the next start began. When the retries ran out, nobody started again and the
// browser stayed open for good. On the other states the library calls this.destroy() itself, while removeSession, closeClient and the
// next start also call destroy(): two calls at once both saw the browser connected and closed it twice.
// destroyOnce makes every destroy() of one client (the library's included) share a single close.
type Closable = { destroy: () => Promise<any> };

const guarded = new WeakSet<object>();

export const destroyOnce = <T extends Closable>(client: T): T => {
  if (guarded.has(client)) return client;
  const original = client.destroy.bind(client);
  let closing: Promise<void> | null = null;
  client.destroy = () => {
    if (!closing) closing = Promise.resolve().then(original).then(() => undefined);
    return closing;
  };
  guarded.add(client);
  return client;
};

// the "disconnected" event: the browser of this client is closed now, without waiting for the next start; a browser that does not answer
// does not hold the handler (closeClient later kills what was left)
export const closeBrowserOnDisconnect = async (client: Closable, timeoutMs = 15000): Promise<void> => {
  await Promise.race([
    Promise.resolve().then(() => client.destroy()).catch(() => undefined),
    new Promise(r => setTimeout(r, timeoutMs).unref?.())
  ]);
};
