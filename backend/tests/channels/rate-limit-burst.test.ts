import { EventEmitter } from "events";
import { describe, expect, it } from "vitest";

import rateLimit from "../../src/middleware/rateLimit";

// a login answered later (bcrypt takes time): the failure must count before the answer, or a burst of tries sent together passes whole
const fakeRes = () => Object.assign(new EventEmitter(), { statusCode: 200, setHeader: () => undefined });
const call = (mw: any, status: number) => {
  const res = fakeRes();
  try {
    mw({ ip: "1.2.3.4", body: {} }, res, () => undefined);
  } catch (err: any) {
    return { blocked: err.statusCode === 429, finish: () => undefined };
  }
  return { blocked: false, finish: () => { res.statusCode = status; res.emit("finish"); } };
};

describe("limite de tentativas de login", () => {
  it("uma rajada de tentativas em paralelo passa no máximo o limite antes de qualquer resposta", () => {
    const mw = rateLimit({ windowMs: 60000, max: 3, failuresOnly: true });
    const burst = Array.from({ length: 20 }, () => call(mw, 401));
    expect(burst.filter(c => !c.blocked).length).toBe(3);
    burst.forEach(c => c.finish());
    expect(call(mw, 401).blocked).toBe(true);
  });
  it("quem acerta a senha devolve a vaga: os acertos não contam", () => {
    const mw = rateLimit({ windowMs: 60000, max: 2, failuresOnly: true });
    for (let i = 0; i < 5; i += 1) {
      const c = call(mw, 200);
      expect(c.blocked).toBe(false);
      c.finish();
    }
    const a = call(mw, 401); a.finish();
    const b = call(mw, 401); b.finish();
    expect(call(mw, 401).blocked).toBe(true);
  });
});
