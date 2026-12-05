import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";

import { markSessionForCopy } from "../../src/helpers/SessionCopy";

// ESP-019 C2: when a number's WhatsApp Web is ready (a QR Code was read, or the session came back), the API leaves a mark with its id;
// deploy/vps/copia-horaria.sh (cron, as root) copies that session out of the server and removes the mark. The API never runs the copy itself.
describe("aviso de sessão para copiar (ESP-019 C2)", () => {
  const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "copias-sessao-"));

  it("cria copias-sessao/<id>, um por número, sem nada dentro que identifique alguém", async () => {
    const d = path.join(dir(), "copias-sessao");
    await markSessionForCopy(7, d);
    await markSessionForCopy(7, d);
    await markSessionForCopy(12, d);
    expect(fs.readdirSync(d).sort()).toEqual(["12", "7"]);
    expect(fs.readFileSync(path.join(d, "7"), "utf8")).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("um id que não é número não vira arquivo; um erro de disco não derruba a sessão", async () => {
    const d = path.join(dir(), "copias-sessao");
    await markSessionForCopy("../../etc/x" as any, d);
    expect(fs.existsSync(d) ? fs.readdirSync(d) : []).toEqual([]);
    await expect(markSessionForCopy(3, "/dev/null/nao-existe")).resolves.toBeUndefined();
  });
});
