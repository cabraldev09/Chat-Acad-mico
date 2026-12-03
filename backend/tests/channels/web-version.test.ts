import { describe, expect, it } from "vitest";

import { WEB_VERSION_REMOTE, webVersionOptions } from "../../src/providers/WhatsApp/WebVersion";
import { QR_DOWN_WINDOW_MS, qrDisconnectNotice } from "../../src/services/SystemServices/QrVersionAlert";
import { disconnectNote } from "../../src/providers/WhatsApp/SessionNotes";

describe("versão fixa do WhatsApp Web (WWEBJS_WEB_VERSION)", () => {
  it("sem a variável: nenhuma opção, o comportamento de hoje", () => {
    expect(webVersionOptions({})).toEqual({});
    expect(webVersionOptions({ WWEBJS_WEB_VERSION: "   " })).toEqual({});
  });
  it("com a variável: fixa a versão e busca a página dela num endereço remoto, sem exigir (cai na versão do site se não achar)", () => {
    expect(webVersionOptions({ WWEBJS_WEB_VERSION: "2.3000.1017054665" })).toEqual({
      webVersion: "2.3000.1017054665",
      webVersionCache: { type: "remote", remotePath: WEB_VERSION_REMOTE, strict: false }
    });
  });
  it("endereço próprio, pasta local e modo estrito são opcionais", () => {
    const remote = webVersionOptions({ WWEBJS_WEB_VERSION: "2.3000.1", WWEBJS_WEB_VERSION_URL: "https://exemplo.com/wa/{version}.html", WWEBJS_WEB_VERSION_STRICT: "true" });
    expect(remote.webVersionCache).toEqual({ type: "remote", remotePath: "https://exemplo.com/wa/{version}.html", strict: true });
    const local = webVersionOptions({ WWEBJS_WEB_VERSION: "2.3000.1", WWEBJS_WEB_VERSION_DIR: "/data/wwebjs-versoes" });
    expect(local.webVersionCache).toEqual({ type: "local", path: "/data/wwebjs-versoes", strict: false });
  });
  it("versão com formato estranho ou endereço sem https/sem {version} é ignorado (volta ao comportamento de hoje)", () => {
    expect(webVersionOptions({ WWEBJS_WEB_VERSION: "../../etc/passwd" })).toEqual({});
    expect(webVersionOptions({ WWEBJS_WEB_VERSION: "2.3000.1", WWEBJS_WEB_VERSION_URL: "http://exemplo.com/{version}.html" }).webVersionCache).toMatchObject({ remotePath: WEB_VERSION_REMOTE });
    expect(webVersionOptions({ WWEBJS_WEB_VERSION: "2.3000.1", WWEBJS_WEB_VERSION_URL: "https://exemplo.com/fixo.html" }).webVersionCache).toMatchObject({ remotePath: WEB_VERSION_REMOTE });
  });
});

describe("aviso de número QR que cai logo depois de o servidor subir", () => {
  const startedAt = 1_000_000;
  const base = { name: "WhatsApp de Ana", channel: "whatsapp", status: "DISCONNECTED", previous: "CONNECTED", note: "Desconectou (x); reconectando.", startedAt, now: startedAt + 5 * 60000, versionChanged: false, pinned: "" };
  it("caiu em até 15 minutos da subida: aviso para a gestão, sugerindo conferir a versão", () => {
    const n = qrDisconnectNotice(base)!;
    expect(n.level).toBe("warning");
    expect(n.title).toContain("WhatsApp de Ana");
    expect(n.body).toContain("WWEBJS_WEB_VERSION");
    expect(n.link).toBe("/connections");
    expect(n.key).toBe("wwebjs_down");
  });
  it("depois de trocar a versão, o texto diz isso", () => {
    expect(qrDisconnectNotice({ ...base, versionChanged: true, pinned: "2.3000.1" })!.body).toContain("2.3000.1");
  });
  it("fora da janela, de outro canal, sem mudança de estado ou saída pedida pelo celular: nada", () => {
    expect(qrDisconnectNotice({ ...base, now: startedAt + QR_DOWN_WINDOW_MS + 1 })).toBeNull();
    expect(qrDisconnectNotice({ ...base, channel: "whatsapp_cloud" })).toBeNull();
    expect(qrDisconnectNotice({ ...base, status: "CONNECTED" })).toBeNull();
    expect(qrDisconnectNotice({ ...base, previous: "DISCONNECTED" })).toBeNull();
    expect(qrDisconnectNotice({ ...base, note: disconnectNote("LOGOUT") })).toBeNull();
    expect(qrDisconnectNotice({ ...base, note: disconnectNote("max qrcode") })).toBeNull();
  });
});
