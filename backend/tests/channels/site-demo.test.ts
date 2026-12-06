import { describe, expect, it } from "vitest";

import { DEMO_STATUSES, SITE_EVENTS, cleanDemo, cleanSource, isBot, statsOf } from "../../src/helpers/SiteForm";

const valid = { name: " Ana Souza ", institution: "Faculdade Exemplo", phone: "(69) 99999-0000", email: "ana@exemplo.com.br", message: "Somos 12 consultores", consent: true };

describe("pedido de demonstração do /site", () => {
  it("aceita o pedido completo, com o telefone só em dígitos e com o 55 do Brasil", () => {
    expect(cleanDemo(valid)).toEqual({ name: "Ana Souza", institution: "Faculdade Exemplo", phone: "5569999990000", email: "ana@exemplo.com.br", message: "Somos 12 consultores" });
  });
  it("e-mail e mensagem são opcionais", () => {
    expect(cleanDemo({ ...valid, email: "", message: "" })).toMatchObject({ email: null, message: null });
  });
  it("recusa sem nome, sem instituição, telefone curto, e-mail inválido ou sem o aceite da privacidade", () => {
    expect(() => cleanDemo({ ...valid, name: "A" })).toThrow("ERR_SITE_DEMO_NAME");
    expect(() => cleanDemo({ ...valid, institution: "" })).toThrow("ERR_SITE_DEMO_INSTITUTION");
    expect(() => cleanDemo({ ...valid, phone: "1234" })).toThrow("ERR_SITE_DEMO_PHONE");
    expect(() => cleanDemo({ ...valid, email: "ana@" })).toThrow("ERR_SITE_DEMO_EMAIL");
    expect(() => cleanDemo({ ...valid, consent: false })).toThrow("ERR_SITE_DEMO_CONSENT");
  });
  it("corta textos longos", () => {
    const out = cleanDemo({ ...valid, message: "x".repeat(2000), institution: "y".repeat(500) });
    expect(out.message).toHaveLength(600);
    expect(out.institution).toHaveLength(160);
  });
  it("o campo escondido preenchido é robô (o pedido é ignorado sem avisar)", () => {
    expect(isBot({ website: "http://spam" })).toBe(true);
    expect(isBot({ website: "" })).toBe(false);
    expect(isBot({})).toBe(false);
  });
  it("as situações do pedido", () => {
    expect(DEMO_STATUSES).toEqual(["new", "contacted", "done"]);
  });
});

describe("contagem do /site, sem identificar ninguém", () => {
  it("só os eventos conhecidos", () => {
    expect(SITE_EVENTS).toEqual(["visit", "demo_click", "demo_sent"]);
  });
  it("a origem vem do utm_source, limpa; sem origem é direto", () => {
    expect(cleanSource("Instagram")).toBe("instagram");
    expect(cleanSource(" google-ads ")).toBe("google-ads");
    expect(cleanSource("<script>")).toBe("script");
    expect(cleanSource("")).toBe("direto");
    expect(cleanSource(undefined)).toBe("direto");
    expect(cleanSource("a".repeat(100))).toHaveLength(40);
  });
  it("o resumo soma por evento e por origem, com a taxa de pedidos sobre visitas", () => {
    const rows = [
      { event: "visit", source: "direto", count: 80 },
      { event: "visit", source: "instagram", count: 20 },
      { event: "demo_click", source: "instagram", count: 6 },
      { event: "demo_sent", source: "instagram", count: 2 },
      { event: "demo_sent", source: "direto", count: 3 }
    ];
    const s = statsOf(rows);
    expect(s.totals).toEqual({ visit: 100, demo_click: 6, demo_sent: 5, rate: 5 });
    expect(s.sources[0]).toEqual({ source: "direto", visit: 80, demo_click: 0, demo_sent: 3 });
    expect(s.sources[1]).toEqual({ source: "instagram", visit: 20, demo_click: 6, demo_sent: 2 });
  });
  it("sem visitas a taxa é zero", () => {
    expect(statsOf([]).totals).toEqual({ visit: 0, demo_click: 0, demo_sent: 0, rate: 0 });
  });
});
