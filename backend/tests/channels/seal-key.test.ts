import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Op } from "sequelize";

import authConfig from "../../src/config/auth";
import {
  hasOwnSealKey, lookupHash, lookupHashWith, lookupHashes, openBytes, openSecret, openWith, sealBytes, sealBytesWith, sealSecret, sealStateOf, sealWith
} from "../../src/helpers/Secrets";
import { cpfWhere } from "../../src/helpers/Cpf";
import { resealConfig, resealValue, rotateDatabase, rotateFiles, SealDb } from "../../src/services/SystemServices/SealRotation";

const OLD = authConfig.secret;
const NEW = "chave-propria-de-teste-0123456789abcdef";
const OTHER = "outra-chave-qualquer-de-teste-fedcba98";

beforeEach(() => { delete process.env.SEAL_KEY; });
afterEach(() => { delete process.env.SEAL_KEY; });

describe("SEAL_KEY: a chave própria que sela os segredos", () => {
  it("sem SEAL_KEY nada muda: sela e abre com a chave derivada do JWT_SECRET", () => {
    expect(hasOwnSealKey()).toBe(false);
    const sealed = sealSecret("sk-teste-123");
    expect(openWith(OLD, sealed)).toBe("sk-teste-123");
    expect(sealStateOf(sealed)).toBe("new");
    expect(lookupHash("12345678909")).toBe(lookupHashWith(OLD, "12345678909"));
  });

  it("com SEAL_KEY, o que é gravado agora abre com a nova chave e não com a antiga", () => {
    process.env.SEAL_KEY = NEW;
    expect(hasOwnSealKey()).toBe(true);
    const sealed = sealSecret("sk-teste-123");
    expect(openWith(NEW, sealed)).toBe("sk-teste-123");
    expect(openWith(OLD, sealed)).toBeNull();
    expect(openSecret(sealed)).toBe("sk-teste-123");
    expect(sealStateOf(sealed)).toBe("new");
  });

  it("com SEAL_KEY, o que foi selado antes (chave do JWT_SECRET) continua abrindo", () => {
    const before = sealSecret("sk-antigo-999");
    process.env.SEAL_KEY = NEW;
    expect(openSecret(before)).toBe("sk-antigo-999");
    expect(sealStateOf(before)).toBe("old");
  });

  it("valor selado com uma chave que o servidor não tem: não abre, sem lançar erro", () => {
    process.env.SEAL_KEY = NEW;
    const foreign = sealWith(OTHER, "segredo");
    expect(openSecret(foreign)).toBe("");
    expect(sealStateOf(foreign)).toBe("none");
  });

  it("SEAL_KEY igual ao JWT_SECRET não duplica a chave", () => {
    process.env.SEAL_KEY = OLD;
    expect(hasOwnSealKey()).toBe(false);
  });

  it("arquivos (bytes): sela com a nova e abre também os antigos", () => {
    const bytes = Buffer.from("conteudo-de-uma-foto");
    const before = sealBytes(bytes);
    process.env.SEAL_KEY = NEW;
    expect(openBytes(before).equals(bytes)).toBe(true);
    const now = sealBytes(bytes);
    expect(openBytes(now).equals(bytes)).toBe(true);
    expect(() => openBytes(sealBytesWith(OTHER, bytes))).toThrow();
  });
});

describe("hash de busca do CPF na transição", () => {
  it("com SEAL_KEY o hash gravado é o novo; a busca aceita o novo e o antigo", () => {
    const old = lookupHash("12345678909");
    process.env.SEAL_KEY = NEW;
    const novo = lookupHash("12345678909");
    expect(novo).not.toBe(old);
    expect(novo).toBe(lookupHashWith(NEW, "12345678909"));
    expect(lookupHashes("12345678909")).toEqual([novo, old]);
    const where = cpfWhere("123.456.789-09");
    const hashes = where[Op.or][0].cpfHash[Op.in];
    expect(hashes).toEqual([novo, old]);
  });
  it("sem SEAL_KEY a busca usa só o hash atual; CPF incompleto não acha nada", () => {
    expect(lookupHashes("12345678909")).toEqual([lookupHashWith(OLD, "12345678909")]);
    expect(cpfWhere("123")).toEqual({ cpf: "-" });
  });
});

describe("mover valores selados para a nova chave", () => {
  it("valor da chave antiga é selado de novo; o que já está na nova fica como está; o que não abre é contado", () => {
    const old = sealWith(OLD, "abc");
    const moved = resealValue(old, NEW, [OLD])!;
    expect(moved.changed).toBe(true);
    expect(openWith(NEW, moved.value)).toBe("abc");
    const same = resealValue(moved.value, NEW, [OLD])!;
    expect(same).toMatchObject({ changed: false, value: moved.value });
    expect(resealValue(sealWith(OTHER, "x"), NEW, [OLD])).toBeNull();
  });
  it("config de conexão: só as credenciais seladas mudam", () => {
    const stored = JSON.stringify({ phoneNumberId: "123", accessToken: sealWith(OLD, "EAAtoken"), appSecret: sealWith(OTHER, "perdido"), verifyToken: "texto-puro" });
    const r = resealConfig(stored, NEW, [OLD]);
    const parsed = JSON.parse(r.value);
    expect([r.moved, r.current, r.lost]).toEqual([1, 0, 1]);
    expect(openWith(NEW, parsed.accessToken)).toBe("EAAtoken");
    expect(parsed.phoneNumberId).toBe("123");
    expect(parsed.verifyToken).toBe("texto-puro");
    expect(parsed.appSecret).toBe(JSON.parse(stored).appSecret);
  });
});

// a fake database: tables as arrays of rows, with the SQL read only for the table and column names
const fakeDb = (tables: Record<string, Array<Record<string, any>>>): SealDb & { writes: number } => {
  const db: any = { writes: 0 };
  db.select = async (sql: string) => {
    const m = sql.match(/SELECT "(\w+)" AS id, "(\w+)" AS v(?:, "(\w+)" AS h)? FROM "(\w+)"/)!;
    const rows = tables[m[4]];
    if (!rows) throw new Error("no such table");
    return rows.filter(r => String(r[m[2]] || "").includes("enc:v1:")).map(r => ({ id: r[m[1]], v: r[m[2]], ...(m[3] ? { h: r[m[3]] } : {}) }));
  };
  db.update = async (sql: string, values: Record<string, any>) => {
    const m = sql.match(/UPDATE "(\w+)" SET (.*) WHERE "(\w+)" = :id/)!;
    const row = tables[m[1]].find(r => r[m[3]] === values.id)!;
    for (const part of m[2].split(", ")) {
      const [col, ph] = part.split(" = ");
      row[col.replace(/"/g, "")] = values[ph.slice(1)];
    }
    db.writes += 1;
  };
  return db;
};

describe("rotação no banco (núcleo do scripts/rotate-seal-key.js)", () => {
  const cpf = "12345678909";
  const build = () => ({
    Settings: [{ key: "ai_anthropic_key", value: sealWith(OLD, "sk-1") }, { key: "plain", value: "texto" }],
    AiAgents: [{ id: 1, apiKey: sealWith(OLD, "sk-2") }],
    Whatsapps: [{ id: 1, config: JSON.stringify({ accessToken: sealWith(OLD, "EAA") }) }],
    Leads: [{ id: 1, cpf: sealWith(OLD, cpf), cpfHash: lookupHashWith(OLD, cpf) }, { id: 2, cpf: sealWith(OTHER, cpf), cpfHash: "x" }],
    Proposals: [{ id: 1, recipientCpf: sealWith(OLD, cpf), recipientCpfHash: lookupHashWith(OLD, cpf) }],
    EnrollmentForms: [{ id: 1, data: sealWith(OLD, "{\"cpf\":\"1\"}") }]
  });

  it("dry-run só conta: nada é gravado", async () => {
    const t = build();
    const before = JSON.stringify(t);
    const db = fakeDb(t);
    const rep = await rotateDatabase(db, NEW, [OLD], true);
    expect(db.writes).toBe(0);
    expect(JSON.stringify(t)).toBe(before);
    expect(rep.find(r => r.name === "lead_cpf")).toMatchObject({ total: 2, moved: 1, lost: 1 });
  });

  it("sela tudo de novo, recalcula os hashes, e uma segunda rodada não muda nada (idempotente)", async () => {
    const t = build();
    const db = fakeDb(t);
    const rep = await rotateDatabase(db, NEW, [OLD], false);
    expect(openWith(NEW, t.Settings[0].value)).toBe("sk-1");
    expect(t.Settings[1].value).toBe("texto");
    expect(openWith(NEW, t.AiAgents[0].apiKey)).toBe("sk-2");
    expect(openWith(NEW, JSON.parse(t.Whatsapps[0].config).accessToken)).toBe("EAA");
    expect(openWith(NEW, t.Leads[0].cpf)).toBe(cpf);
    expect(t.Leads[0].cpfHash).toBe(lookupHashWith(NEW, cpf));
    expect(t.Proposals[0].recipientCpfHash).toBe(lookupHashWith(NEW, cpf));
    expect(openWith(NEW, t.EnrollmentForms[0].data)).toBe("{\"cpf\":\"1\"}");
    // the value no key opens stays as it was, and is reported
    expect(t.Leads[1].cpfHash).toBe("x");
    expect(rep.reduce((n, r) => n + r.lost, 0)).toBe(1);
    const writes = db.writes;
    const again = await rotateDatabase(db, NEW, [OLD], false);
    expect(db.writes).toBe(writes);
    expect(again.reduce((n, r) => n + r.moved + r.hashes, 0)).toBe(0);
  });

  it("tabela que o banco não tem é pulada", async () => {
    const rep = await rotateDatabase(fakeDb({ Settings: [] }), NEW, [OLD], false);
    expect(rep.find(r => r.name === "enrollment_forms")!.skipped).toBe(true);
  });
});

describe("rotação dos arquivos das fichas", () => {
  it("sela de novo os arquivos da chave antiga, sem deixar arquivo temporário", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fichas-"));
    const name = `${"a".repeat(36)}.bin`;
    fs.writeFileSync(path.join(dir, name), sealBytesWith(OLD, Buffer.from("foto")));
    expect(rotateFiles(dir, NEW, [OLD], true)).toMatchObject({ total: 1, moved: 1 });
    expect(openWith(NEW, "x")).toBeNull();
    expect(rotateFiles(dir, NEW, [OLD], false)).toMatchObject({ total: 1, moved: 1 });
    expect(rotateFiles(dir, NEW, [OLD], false)).toMatchObject({ total: 1, moved: 0, already: 1 });
    expect(fs.readdirSync(dir)).toEqual([name]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
