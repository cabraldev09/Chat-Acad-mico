import { describe, expect, it } from "vitest";
import { isFreshReaction } from "../../src/helpers/ReactionFreshness";

const NOW = Date.UTC(2026, 11, 4, 0, 0, 0);

describe("reação antiga reenviada pelo WhatsApp ao conectar", () => {
  it("reação de agora conta como nova", () => {
    expect(isFreshReaction(new Date(NOW - 5000), NOW)).toBe(true);
  });
  it("reação de meses atrás (histórico) não é nova: não deve mexer na lista", () => {
    expect(isFreshReaction(new Date(Date.UTC(2026, 7, 5, 21, 5)), NOW)).toBe(false);
  });
  it("o limite é de 10 minutos", () => {
    expect(isFreshReaction(new Date(NOW - 9 * 60000), NOW)).toBe(true);
    expect(isFreshReaction(new Date(NOW - 11 * 60000), NOW)).toBe(false);
  });
  it("sem hora conhecida (outros canais) segue como antes: nova", () => {
    expect(isFreshReaction(null, NOW)).toBe(true);
  });
  it("hora inválida não derruba: trata como nova", () => {
    expect(isFreshReaction(new Date("x"), NOW)).toBe(true);
  });
});
