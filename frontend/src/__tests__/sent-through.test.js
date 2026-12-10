import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { sentThrough, connectionKind } from "../utils/sentThrough";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, "..", p), "utf8");

describe("grade e print enviados fora das 24 h do número oficial", () => {
  it("diz por qual número saiu quando o envio trocou para o QR Code", () => {
    expect(sentThrough({ ok: true, fellBack: true, connection: { id: 2, name: "Comercial", channel: "whatsapp" } })).toBe(
      ' Foi pelo número "Comercial", porque o número oficial está fora das 24 horas.'
    );
  });

  it("não diz nada quando saiu pelo número de sempre", () => {
    expect(sentThrough({ ok: true, fellBack: false })).toBe("");
    expect(sentThrough(undefined)).toBe("");
  });

  it("a lista de números mostra o tipo de cada um", () => {
    expect(connectionKind({ channel: "whatsapp_cloud" })).toBe(" (oficial)");
    expect(connectionKind({ channel: "whatsapp" })).toBe(" (QR Code)");
    expect(connectionKind({ channel: "instagram" })).toBe("");
  });

  it("as duas telas usam o aviso e a lista com o tipo do número", () => {
    for (const f of ["pages/Grades/index.js", "pages/CourseMaterials/index.js"]) {
      const src = read(f);
      expect(src).toContain("sentThrough(data)");
      expect(src).toContain("connectionKind(w)");
    }
  });
});
