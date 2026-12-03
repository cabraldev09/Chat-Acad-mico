import { describe, expect, it } from "vitest";

import { resolveAppRole, startsSessionsAndWorkers, servesPublicApi } from "../../src/config/appRole";
import { safeEqual, secretIsValid } from "../../src/internal/secret";

const SECRET = "s".repeat(32);

describe("APP_ROLE: o papel do contêiner", () => {
  it("sem a variável vale all, igual a hoje, sem aviso", () => {
    const r = resolveAppRole({});
    expect(r).toMatchObject({ role: "all", warnings: [] });
  });

  it("all, api e whatsapp são aceitos (com espaços e maiúsculas)", () => {
    expect(resolveAppRole({ APP_ROLE: "all" }).role).toBe("all");
    expect(resolveAppRole({ APP_ROLE: " ALL " }).role).toBe("all");
    expect(resolveAppRole({ APP_ROLE: "api", INTERNAL_API_SECRET: SECRET }).role).toBe("api");
    expect(resolveAppRole({ APP_ROLE: "WhatsApp", INTERNAL_API_SECRET: SECRET }).role).toBe("whatsapp");
  });

  it("valor inválido vira all com aviso", () => {
    const r = resolveAppRole({ APP_ROLE: "separado" });
    expect(r.role).toBe("all");
    expect(r.warnings.join(" ")).toMatch(/APP_ROLE/);
  });

  it("api sem segredo interno válido volta para all (o caminho de hoje) e avisa; o segredo nunca aparece no aviso", () => {
    const short = "curto-demais-123";
    const r = resolveAppRole({ APP_ROLE: "api", INTERNAL_API_SECRET: short });
    expect(r.role).toBe("all");
    expect(r.warnings.join(" ")).toMatch(/INTERNAL_API_SECRET/);
    expect(r.warnings.join(" ")).not.toContain(short);
    expect(resolveAppRole({ APP_ROLE: "api" }).role).toBe("all");
  });

  it("whatsapp sem segredo continua whatsapp, mas diz que o segredo não é válido (o servidor recusa subir)", () => {
    const r = resolveAppRole({ APP_ROLE: "whatsapp", INTERNAL_API_SECRET: "x" });
    expect(r.role).toBe("whatsapp");
    expect(r.secretOk).toBe(false);
  });

  it("quem inicia sessões QR e tarefas: all e whatsapp; quem serve a API pública: all e api", () => {
    expect(["all", "api", "whatsapp"].map(r => startsSessionsAndWorkers(r as any))).toEqual([true, false, true]);
    expect(["all", "api", "whatsapp"].map(r => servesPublicApi(r as any))).toEqual([true, true, false]);
  });
});

describe("segredo interno", () => {
  it("exige 32 caracteres", () => {
    expect(secretIsValid("a".repeat(31))).toBe(false);
    expect(secretIsValid("a".repeat(32))).toBe(true);
    expect(secretIsValid(undefined)).toBe(false);
  });

  it("compara em tempo constante: igual, diferente, de tamanhos diferentes e vazio", () => {
    expect(safeEqual(SECRET, SECRET)).toBe(true);
    expect(safeEqual(SECRET, "t".repeat(32))).toBe(false);
    expect(safeEqual(SECRET, "s".repeat(31))).toBe(false);
    expect(safeEqual(SECRET, "")).toBe(false);
    expect(safeEqual("", "")).toBe(false);
    expect(safeEqual(SECRET, undefined as any)).toBe(false);
  });
});
