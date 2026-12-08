import React from "react";
import { existsSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { CompanyContext } from "../context/Company/CompanyContext";
import Landing from "../pages/Site/Landing";
import { TOPICS } from "../pages/Site/topics";
import { simulate, brl } from "../pages/Site/calc";
import { demoBody } from "../pages/Site/sections/Demo";
import { BRANDS } from "../pages/Site/sections/Integrations";
import { LEAKS, LEVERS } from "../pages/Site/sections/Revenue";
import { COLUMNS, ROWS } from "../pages/Site/sections/Compare";
import { jsonLd, SITE_META } from "../pages/Site/meta";
import { WhatsAppBrand } from "../icons/brands";

vi.mock("../pages/Site/track", () => ({ countVisit: vi.fn(), hit: vi.fn(), sendDemo: vi.fn(() => Promise.resolve({ data: { ok: true } })) }));

const here = dirname(fileURLToPath(import.meta.url));
const company = { name: "Plataforma Ingressa", legalName: "Empresa Teste", supportPhone: "69999990000", supportEmail: "contato@exemplo.com" };
const page = () => render(
  <MemoryRouter initialEntries={["/site"]}>
    <CompanyContext.Provider value={{ company, loaded: true, reload: () => Promise.resolve() }}>
      <Landing />
    </CompanyContext.Provider>
  </MemoryRouter>
);

beforeEach(() => {
  window.matchMedia = (q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  window.scrollTo = () => {};
  Element.prototype.scrollTo = function scrollTo() {};
});
afterEach(() => cleanup());

const text = (el) => (el ? el.textContent : "");
// no invented percentages or promises in the copy of the new sections
const PROMISE = /\b\d+\s?%|dobr[ae]|tripl|garant/i;

describe("site: onde o polo perde dinheiro e como o sistema resolve", () => {
  it("a seção mostra cada perda com o que o sistema faz e o efeito no faturamento, e as alavancas", () => {
    const { container } = page();
    const sec = container.querySelector("#faturamento");
    expect(sec).toBeTruthy();
    expect(text(sec.querySelector("h2"))).toMatch(/perde dinheiro/);
    expect(sec.querySelectorAll(".lx-leaks > li")).toHaveLength(LEAKS.length);
    LEAKS.forEach(([Icon, pain, fix, effect]) => {
      expect(typeof Icon === "function" || typeof Icon === "object").toBe(true);
      [pain, fix, effect].forEach((s) => expect(text(sec)).toContain(s));
    });
    expect(text(sec)).toMatch(/aumenta o faturamento/);
    LEVERS.forEach(([, , title]) => expect(text(sec)).toContain(title));
    expect(text(sec)).not.toMatch(PROMISE);
    expect(sec.querySelector('a[href="#simulador"]')).toBeTruthy();
  });
});

describe("site: simulador de faturamento", () => {
  it("é conta simples com os números do visitante", () => {
    const r = simulate({ leads: 200, conversion: 5, fee: 100, monthly: 300, extra: 2 });
    expect(r.now).toBe(10);
    expect(r.after).toBe(12);
    expect(r.conversionAfter).toBe(6);
    expect(r.feesPerMonth).toBe(200);
    expect(r.tuitionPerMonth).toBe(600);
    // 12 months of fees + the extra students paying from the month they enrol: 1 + 2 + ... + 12 = 78 monthly payments
    expect(r.year).toBe(200 * 12 + 600 * 78);
  });

  it("aceita número no formato brasileiro, ignora o que não é número e nunca passa do total de leads", () => {
    expect(simulate({ leads: "1.000", conversion: "2,5", fee: "99,90", monthly: "abc", extra: 3 })).toMatchObject({ leads: 1000, conversion: 2.5, fee: 99.9, monthly: 0, now: 25, extra: 3 });
    expect(simulate({ leads: 10, conversion: 90, extra: 50 }).extra).toBe(1);
    expect(simulate({ leads: 10, conversion: 500, extra: 1 }).conversion).toBe(100);
    expect(simulate({}).year).toBe(0);
    expect(brl(1234.4)).toMatch(/^R\$ 1\.234$/);
  });

  it("a tela recalcula ao digitar e diz que é um exemplo, não promessa", () => {
    const { container } = page();
    const sec = container.querySelector("#simulador");
    expect(sec).toBeTruthy();
    expect(text(sec)).toMatch(/não uma promessa/i);
    const inputs = [...sec.querySelectorAll("input")];
    expect(inputs.length).toBe(5);
    inputs.forEach((i) => expect(i.closest("label") || sec.querySelector(`label[for="${i.id}"]`)).toBeTruthy());
    const before = text(sec);
    fireEvent.change(inputs[inputs.length - 1], { target: { value: "4" } });
    expect(text(sec)).not.toBe(before);
  });
});

describe("site: integrações e marcas", () => {
  it("só aparecem plataformas que o sistema usa, cada logo com o nome da marca", () => {
    const { container } = page();
    const sec = container.querySelector("#integracoes");
    expect(sec).toBeTruthy();
    const chips = [...sec.querySelectorAll(".sl-brand")];
    expect(chips.length).toBeGreaterThan(5);
    chips.forEach((li) => {
      const name = li.getAttribute("title");
      expect(name).toBeTruthy();
      expect(text(li)).toBe(name);
      expect(li.querySelector("svg").getAttribute("aria-hidden")).toBe("true");
    });
    const names = chips.map((li) => li.getAttribute("title"));
    ["WhatsApp", "Instagram", "Telegram", "Facebook", "TikTok", "Pix"].forEach((n) => expect(names.join("|")).toMatch(new RegExp(n)));
    Object.values(BRANDS).forEach((b) => expect(b.name).toBeTruthy());
    expect(text(container.querySelector("footer"))).toMatch(/Marcas citadas pertencem aos seus donos/);
  });

  it("a logo com título vira imagem com nome para leitor de tela", () => {
    const { container } = render(<WhatsAppBrand title="WhatsApp" />);
    const svg = container.querySelector("svg");
    expect(svg.getAttribute("aria-label")).toBe("WhatsApp");
    expect(text(svg.querySelector("title"))).toBe("WhatsApp");
  });
});

describe("site: assuntos com ícone e telas atuais", () => {
  it("cada aba tem ícone, e cada tela usada existe em assets/site", () => {
    const { container } = page();
    const tabs = [...container.querySelectorAll('#recursos [role="tab"]')];
    expect(tabs).toHaveLength(TOPICS.length);
    TOPICS.forEach((t) => expect(t.Icon).toBeTruthy());
    const src = readFileSync(join(here, "../pages/Site/topics.js"), "utf8");
    const imports = [...src.matchAll(/from "(\.\.\/\.\.\/assets\/site\/[^"]+)"/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThanOrEqual(10);
    imports.forEach((p) => expect(existsSync(join(here, "../pages/Site", p))).toBe(true));
    TOPICS.forEach((t) => expect(t.shot).toBeTruthy());
  });
});

describe("site: postagens automáticas nas redes", () => {
  it("fala do que existe (calendário, várias redes, primeiro comentário, palavra-chave, alertas, acesso por polo) sem prometer métricas", () => {
    const { container } = page();
    const sec = container.querySelector("#postagens");
    expect(sec).toBeTruthy();
    const names = [...sec.querySelectorAll(".sl-brand")].map((li) => li.getAttribute("title"));
    expect(names).toEqual(expect.arrayContaining(["Instagram", "Facebook", "TikTok"]));
    const all = text(sec);
    [/semana/i, /várias redes|cada rede/i, /primeiro comentário/i, /palavra/i, /falh/i, /polo/i].forEach((re) => expect(all).toMatch(re));
    expect(all).not.toMatch(/curtidas|alcance|engajamento|seguidores a mais|viraliz/i);
    expect(sec.querySelector("img").getAttribute("loading")).toBe("lazy");
    expect(sec.querySelector('a[href="/site/redes"]')).toBeTruthy();
  });
});

describe("site: para quem é, comparação e assistente de IA", () => {
  it("para quem é: mantenedor, rede de polos, comercial e tutoria", () => {
    const { container } = page();
    const all = text(container.querySelector("#para-quem"));
    [/mantenedor/i, /rede de polos|vários polos/i, /consultor|comercial/i, /tutoria|secretaria/i].forEach((re) => expect(all).toMatch(re));
  });

  it("a comparação não cita concorrente e toda linha tem as três colunas", () => {
    const { container } = page();
    const sec = container.querySelector("#comparar");
    expect(COLUMNS).toHaveLength(3);
    ROWS.forEach(([label, marks]) => { expect(label).toBeTruthy(); expect(marks).toHaveLength(3); marks.forEach((m) => expect(["yes", "part", "no"]).toContain(m)); });
    expect(sec.querySelectorAll("tbody tr")).toHaveLength(ROWS.length);
    expect(text(sec)).not.toMatch(/HubSpot|RD Station|Pipedrive|Salesforce|Kommo|Zoho/i);
  });

  it("o assistente de IA (MCP) diz o limite: nunca matricula e as conversas saem sem dados pessoais", () => {
    const { container } = page();
    const all = text(container.querySelector("#assistente-ia"));
    expect(all).toMatch(/MCP/);
    expect(all).toMatch(/Claude/);
    expect(all).toMatch(/Nunca matricula/);
    expect(all).toMatch(/sem nome, CPF ou telefone/);
  });
});

describe("site: formulário curto e dados para buscadores", () => {
  it("o formulário curto manda os polos na mensagem que a API já guarda", () => {
    expect(demoBody({ name: "Ana", institution: "Polo X", phone: "11900000000", polos: "1 polo", consent: true, website: "" }))
      .toEqual({ name: "Ana", institution: "Polo X", phone: "11900000000", consent: true, website: "", message: "Quantos polos: 1 polo" });
    expect(demoBody({ name: "Ana", institution: "Polo X", phone: "1", polos: "", consent: false, website: "" }).message).toBe("");
  });

  it("o JSON-LD descreve o software sem nota nem avaliação inventada", () => {
    const tag = jsonLd("https://ingressa.site", SITE_META, "/site");
    const json = JSON.parse(tag.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, ""));
    expect(json["@type"]).toBe("SoftwareApplication");
    expect(json.aggregateRating).toBeUndefined();
    expect(json.review).toBeUndefined();
    expect(tag).not.toMatch(/<\/script>.*<\/script>/s);
  });
});
