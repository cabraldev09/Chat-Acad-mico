import { describe, expect, it } from "vitest";
import { arrivedSql, liveSql, originOf } from "../../src/helpers/LeadOrigin";

describe("when a lead arrived and whether it is new", () => {
  const now = new Date("2026-11-29T12:00:00Z");
  it("a person who writes now is a new lead", () => {
    expect(originOf(new Date("2026-11-29T11:50:00Z"), now)).toBe("novo");
    expect(originOf(null, now)).toBe("novo");
  });
  it("a person who had written long before the lead existed is part of the portfolio", () => {
    expect(originOf(new Date("2026-10-20T12:00:00Z"), now)).toBe("importado");
  });
  it("a lead of the reading of a copied conversation is always portfolio", () => {
    expect(originOf(new Date("2026-11-29T11:50:00Z"), now, true)).toBe("importado");
  });
  it("one SQL rule for every count", () => {
    expect(arrivedSql()).toBe("COALESCE(l.firstMessageAt, l.createdAt)");
    expect(liveSql("x")).toBe("x.origin <> 'importado'");
  });
});
