import { describe, expect, it } from "vitest";

import { itemsOf } from "../components/InstagramHealth";

const base = { account: { ok: true, username: "@escola" }, daysLeft: 40, comments: "ok", webhookComments: "ok", lastMessageAt: "2026-12-01T10:00:00Z", lastCommentAt: null };
const state = (h, key) => itemsOf(h).find((i) => i.key === key).state;

describe("saúde da conexão do Instagram", () => {
  it("tudo certo aparece como ok", () => {
    expect(itemsOf(base).map((i) => i.state)).toEqual(["ok", "ok", "ok", "ok", "ok"]);
  });
  it("cada problema diz o que fazer", () => {
    const h = { ...base, account: { ok: false }, daysLeft: 3, comments: "missing", webhookComments: "unknown", lastMessageAt: null };
    expect(state(h, "account")).toBe("bad");
    expect(state(h, "token")).toBe("bad");
    expect(state(h, "comments")).toBe("missing");
    expect(state(h, "activity")).toBe("unknown");
    expect(itemsOf(h).find((i) => i.key === "comments").text).toMatch(/Entrar de novo/);
  });
  it("conexão por chave colada: validade não informada", () => {
    expect(state({ ...base, daysLeft: null }, "token")).toBe("unknown");
  });
});
