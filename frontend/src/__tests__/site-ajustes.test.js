import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { CompanyContext } from "../context/Company/CompanyContext";
import Landing from "../pages/Site/Landing";

vi.mock("../pages/Site/track", () => ({ countVisit: vi.fn(), hit: vi.fn(), sendDemo: vi.fn(() => Promise.resolve({ data: { ok: true } })) }));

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

// a block that entered the screen is marked by the reveal (class "in" or the attribute); the page hides every .sl-rv without that mark
const revealed = (el) => el.classList.contains("in") || el.hasAttribute("data-in");

describe("site: cartões dos recursos", () => {
  it("o cartão continua visível depois de abrir e de fechar com o +", () => {
    const { container } = page();
    const card = container.querySelector("#recursos .sl-big");
    expect(revealed(card)).toBe(true);
    const btn = card.querySelector(".sl-plus");
    fireEvent.click(btn);
    expect(card.classList.contains("open")).toBe(true);
    expect(revealed(card)).toBe(true);
    fireEvent.click(btn);
    expect(revealed(card)).toBe(true);
  });

  it("depois de abrir todos os cartões, nenhum bloco da página fica escondido", () => {
    const { container } = page();
    container.querySelectorAll("#recursos .sl-plus").forEach((btn) => fireEvent.click(btn));
    const blocks = [...container.querySelectorAll(".sl-rv")];
    expect(blocks.length).toBeGreaterThan(10);
    blocks.forEach((blk) => expect(revealed(blk)).toBe(true));
  });

  it("sem informação repetida: cada recurso aparece uma vez, e IA, tutoria, CRM e estatísticas ficam nas suas seções", () => {
    const { container } = page();
    const titles = [...container.querySelectorAll("#recursos .sl-big h3")].map((h) => h.textContent);
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles).toEqual(["Todos os canais", "Caixa de entrada", "Fluxos e campanhas", "Captação e integrações"]);
    expect(container.querySelector("#assistente")).toBeTruthy();
    expect(container.querySelector("#funil")).toBeTruthy();
    expect(container.querySelector("#analises").textContent).toMatch(/Tutoria, retenção e boletos/);
  });

  it("os cartões abertos mostram só pontos do README que o sistema cumpre, sem repetir o texto de outra seção", () => {
    const { container } = page();
    const cap = [...container.querySelectorAll("#recursos .sl-big")].find((c) => /Captação/.test(c.textContent));
    const text = cap.querySelector(".sl-big-more").textContent;
    expect(text).toMatch(/LGPD/);
    expect(text).toMatch(/CSV/);
    expect(text).toMatch(/webhook/i);
  });
});

describe("site: caixa de entrada e órbita", () => {
  it("a tela de Conversas desenhada saiu, e a seção da caixa não repete os cartões dos canais", () => {
    const { container } = page();
    expect(container.querySelector("#caixa")).toBeNull();
    expect(container.querySelector(".sl-inb-app")).toBeNull();
    expect(container.textContent).not.toMatch(/Leitura da IA/);
  });

  it("o elemento acima de Como você ganha matrículas é uma linha mínima, sem os anéis grandes", () => {
    const { container } = page();
    expect(container.querySelector(".sl-orbit-stage")).toBeNull();
    expect(container.querySelector(".sl-ring")).toBeNull();
    const mini = container.querySelector("#integracoes .sl-orbit-mini");
    expect(mini.getAttribute("aria-hidden")).toBe("true");
    // the logo is one small mark (direct child) and the five channels follow it
    expect(mini.querySelectorAll(":scope > img").length).toBe(1);
    expect(mini.querySelectorAll(".sl-orbit-chan").length).toBe(5);
    expect(container.querySelector("#integracoes h2").textContent).toMatch(/visão, ritmo e controle/);
  });

  it("a faixa de partes do sistema não repete nenhuma palavra", () => {
    const { container } = page();
    const strips = container.querySelectorAll("#integracoes .sl-marq");
    expect(strips).toHaveLength(1);
    const first = [...strips[0].querySelectorAll(".sl-gtile")].map((t) => t.textContent);
    const half = first.slice(0, first.length / 2);
    expect(new Set(half).size).toBe(half.length);
  });
});

describe("site: análises acadêmicas", () => {
  it("a seção dos alunos vem depois da proposta e antes da gestão do polo", () => {
    const { container } = page();
    const ids = [...container.querySelectorAll("main section[id]")].map((s) => s.id);
    expect(ids.indexOf("analises")).toBe(ids.indexOf("diferenciais") + 1);
    expect(ids.indexOf("funil")).toBe(ids.indexOf("analises") + 1);
    expect(container.querySelector('header a[href="/site#analises"]')).toBeTruthy();
  });

  it("explica a análise curricular, a análise acadêmica, a previsão de quando o aluno se forma e a tutoria", () => {
    const { container } = page();
    const sec = container.querySelector("#analises");
    const titles = [...sec.querySelectorAll("h3")].map((h) => h.textContent);
    expect(titles).toHaveLength(3);
    expect(titles[2]).toMatch(/tutoria/i);
    expect(titles[0]).toMatch(/análise curricular/i);
    expect(titles[1]).toMatch(/análise acadêmica/i);
    const text = sec.textContent;
    expect(text).toMatch(/dispensadas/i);
    expect(text).toMatch(/previsão de conclusão/i);
    expect(text).toMatch(/Portal do Aluno/);
    // never promises the reuse before the analysis, and says when the dates are not the official ones
    expect(text).toMatch(/decisão da instituição/i);
    expect(text).toMatch(/projetadas|estimad/i);
  });

  it("as cenas desenhadas ficam escondidas do leitor de tela e dizem que são exemplo", () => {
    const { container } = page();
    const scenes = [...container.querySelectorAll("#analises .sl-dif-vis")];
    expect(scenes).toHaveLength(3);
    scenes.forEach((s) => {
      expect(s.getAttribute("aria-hidden")).toBe("true");
      expect(s.textContent).toMatch(/Exemplo ilustrativo/);
    });
  });

  it("a pergunta frequente sobre a previsão de formatura existe e não repete a da mensalidade", () => {
    const { container } = page();
    const faq = [...container.querySelectorAll("#perguntas button")].map((b) => b.textContent);
    expect(faq.filter((q) => /quanto o aluno vai pagar/i.test(q))).toHaveLength(1);
    expect(faq.some((q) => /quando o aluno se forma|previsão de formatura/i.test(q))).toBe(true);
  });
});
