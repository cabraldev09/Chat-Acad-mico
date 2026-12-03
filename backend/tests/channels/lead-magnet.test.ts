import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, fallback: string) => fallback), setSetting: vi.fn() }));

import { isPdfBytes, phoneHash, readMagnetConfig } from "../../src/services/MarketingServices/LeadMagnet";

describe("página de aproveitamento", () => {
  it("aceita só arquivo que começa como PDF, seja qual for o nome", () => {
    expect(isPdfBytes(Buffer.from("%PDF-1.7\n..."))).toBe(true);
    expect(isPdfBytes(Buffer.from("PK\x03\x04 zip"))).toBe(false);
    expect(isPdfBytes(Buffer.from("%PD"))).toBe(false);
    expect(isPdfBytes(null)).toBe(false);
  });

  it("guarda o telefone só como hash", () => {
    const h = phoneHash("5569999990000");
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    expect(h).not.toContain("99999");
    expect(phoneHash("5569999990000")).toBe(h);
  });

  it("começa desligada, com teto diário padrão", async () => {
    const cfg = await readMagnetConfig();
    expect(cfg.enabled).toBe(false);
    expect(cfg.dailyCap).toBe(50);
    expect(cfg.template).toBe("");
  });
});
