import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import channelVerifyLimits, { VERIFY_PER_DAY, VERIFY_PER_MINUTE } from "../../src/middleware/channelVerifyLimits";

// T02: o teto de "Verificar" por pessoa (por minuto e por dia)
describe("teto de conferências de token", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const call = (limits: ReturnType<typeof channelVerifyLimits>, userId: number): number => {
    for (const limit of limits) {
      let passed = false;
      try {
        limit({ user: { id: userId }, ip: "203.0.113.9" } as any, { setHeader: () => {}, on: () => {} } as any, () => { passed = true; });
      } catch (err: any) {
        return err.statusCode;
      }
      if (!passed) return 429;
    }
    return 200;
  };

  it("20 por minuto e 200 por dia, por pessoa; no dia seguinte volta", () => {
    expect([VERIFY_PER_MINUTE, VERIFY_PER_DAY]).toEqual([20, 200]);
    const limits = channelVerifyLimits();
    for (let i = 0; i < 20; i++) expect(call(limits, 1)).toBe(200);
    expect(call(limits, 1)).toBe(429);
    for (let round = 1; round < 10; round++) {
      vi.advanceTimersByTime(61000);
      for (let i = 0; i < 20; i++) expect(call(limits, 1)).toBe(200);
    }
    vi.advanceTimersByTime(61000);
    expect(call(limits, 1)).toBe(429); // a 201ª do dia, mesmo com o minuto zerado
    expect(call(limits, 2)).toBe(200); // outra pessoa não é afetada
    vi.advanceTimersByTime(24 * 60 * 60000);
    expect(call(limits, 1)).toBe(200);
  });
});
