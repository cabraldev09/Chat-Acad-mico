import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { CompanyContext } from "../context/Company/CompanyContext";
import Landing from "../pages/Site/Landing";
import * as track from "../pages/Site/track";
import { TOPICS } from "../pages/Site/topics";
import { PLANS } from "../pages/Site/pricing";
import landingCss from "../pages/Site/landing.css.js";

// the page talks to the API only through track.js: the visits, the clicks and the form are checked here without a network
vi.mock("../pages/Site/track", () => ({ countVisit: vi.fn(), hit: vi.fn(), sendDemo: vi.fn(() => Promise.resolve({ data: { ok: true } })) }));

const company = { name: "Plataforma Ingressa", legalName: "Empresa Teste", supportPhone: "69999990000", supportEmail: "contato@exemplo.com" };

const setMotion = (reduce) => {
  window.matchMedia = (q) => ({ matches: reduce && /reduce/.test(q), media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
};

const page = () => render(
  <MemoryRouter initialEntries={["/site"]}>
    <CompanyContext.Provider value={{ company, loaded: true, reload: () => Promise.resolve() }}>
      <Landing />
    </CompanyContext.Provider>
  </MemoryRouter>
);

beforeEach(() => { setMotion(false); window.scrollTo = () => {}; Element.prototype.scrollTo = function scrollTo() {}; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const text = (el) => (el ? el.textContent : "");

describe("página pública de vendas (/site)", () => {
  it("tem as seções na ordem da página nova, curta, e um título principal só", () => {
    const { container } = page();
    const ids = [...container.querySelectorAll("main section[id]")].map((s) => s.id);
    expect(ids).toEqual(["inicio", "integracoes", "desafios", "como-funciona", "recursos", "faturamento", "simulador", "para-quem", "postagens", "comparar", "assistente-ia", "planos", "seguranca", "perguntas", "demonstracao"]);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  it("o topo tem uma promessa, a demonstração como chamada principal e o caminho para os planos", () => {
    const { container } = page();
    const hero = container.querySelector("#inicio");
    expect(text(hero.querySelector("h1"))).toMatch(/atende e matricula pelo WhatsApp/);
    const [main, second] = hero.querySelectorAll(".lx-cta a");
    expect(main.textContent).toMatch(/Solicitar demonstração/);
    expect(main.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5569999990000\?text=/);
    expect(second.getAttribute("href")).toBe("#planos");
    expect(text(hero)).toMatch(/Plataforma Ingressa para polos de EAD e semipresencial/);
    // the service running is decoration and says it is an example
    expect(hero.querySelector(".sl-hv").getAttribute("aria-hidden")).toBe("true");
    expect(text(hero.querySelector(".sl-hv"))).toMatch(/exemplo ilustrativo/);
  });

  it("os desafios e os passos dizem só o que o sistema faz hoje", () => {
    const { container } = page();
    expect(container.querySelectorAll("#desafios li")).toHaveLength(3);
    const steps = [...container.querySelectorAll("#como-funciona li h3")].map((h) => h.textContent);
    expect(steps).toEqual(["Conecte os canais", "Ensine e teste a assistente", "O consultor fecha na conversa", "A gestão acompanha"]);
  });

  it("os recursos ficam em abas: clique e setas trocam a área, e cada uma leva à sua página", () => {
    const { container } = page();
    const sec = container.querySelector("#recursos");
    const tabs = [...sec.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(TOPICS.map((t) => t.title));
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs.filter((t) => t.tabIndex === 0)).toHaveLength(1);
    fireEvent.click(tabs[2]);
    let panel = sec.querySelector('[role="tabpanel"]');
    expect(panel.getAttribute("aria-labelledby")).toBe(`tab-${TOPICS[2].slug}`);
    expect(text(panel.querySelector("h3"))).toBe(TOPICS[2].h1);
    expect(panel.querySelector("a.lx-link").getAttribute("href")).toBe(`/site/${TOPICS[2].slug}`);
    fireEvent.keyDown(tabs[2], { key: "ArrowRight" });
    expect(tabs[3].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs[3]);
    fireEvent.keyDown(tabs[3], { key: "End" });
    fireEvent.keyDown(tabs[4], { key: "ArrowRight" });
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    panel = sec.querySelector('[role="tabpanel"]');
    expect(panel.querySelector("img").getAttribute("alt")).toMatch(/dados de exemplo/);
  });

  it("os planos mostram os valores de pricing.js, com o Polo recomendado, a implantação e a taxa da Meta à parte", () => {
    const { container } = page();
    const sec = container.querySelector("#planos");
    PLANS.forEach((p) => {
      expect(text(sec)).toContain(p.price);
      expect(text(sec)).toContain(`Implantação de R$ ${p.setup}, uma vez`);
    });
    expect(sec.querySelectorAll(".lx-badge")).toHaveLength(1);
    expect(text(sec.querySelector(".sl-pr.hot h3"))).toMatch(/^Polo/);
    expect(text(sec)).toMatch(/taxa da Meta .* repassada à parte/i);
    expect(sec.querySelector('a[href="/site/planos"]')).toBeTruthy();
  });

  it("as perguntas respondem as dúvidas de quem vai contratar, uma aberta por vez", () => {
    const { container } = page();
    const qs = [...container.querySelectorAll("#perguntas button")];
    const labels = qs.map((b) => b.textContent);
    ["Quanto custa?", "O que a implantação inclui?", "Posso usar o número de WhatsApp que já tenho?", "A assistente virtual inventa informação?", "Preciso trocar o sistema acadêmico da instituição?", "O sistema prevê quando o aluno se forma?"].forEach((q) => expect(labels).toContain(q));
    expect(new Set(labels).size).toBe(labels.length);
    fireEvent.click(qs[3]);
    expect(qs[3].getAttribute("aria-expanded")).toBe("true");
    expect(qs.filter((b) => b.getAttribute("aria-expanded") === "true")).toHaveLength(1);
  });

  it("fala com o mantenedor de polo, usa o nome Plataforma Ingressa e mostra a logo nova", () => {
    const { container } = page();
    expect(text(container.querySelector("footer"))).toMatch(/mantenedores de polo de faculdade EAD e semipresencial/);
    expect(text(container)).not.toMatch(/Chat Acadêmico/);
    expect(container.querySelector('header [role="img"][aria-label="Ingressa"]')).toBeTruthy();
  });

  it("o pedido de demonstração vai pelo formulário, com o aceite da privacidade, e a página conta a visita e o clique", async () => {
    const { container } = page();
    expect(track.countVisit).toHaveBeenCalled();
    const form = container.querySelector("#demonstracao form");
    const field = (name) => form.querySelector(`[name="${name}"]`);
    expect(field("website").closest("[aria-hidden='true']")).toBeTruthy();
    expect(field("website").getAttribute("tabindex")).toBe("-1");
    fireEvent.change(field("name"), { target: { value: "Ana Souza" } });
    fireEvent.change(field("institution"), { target: { value: "Faculdade Exemplo" } });
    fireEvent.change(field("phone"), { target: { value: "69 99999-0000" } });
    fireEvent.change(field("polos"), { target: { value: "2 a 5 polos" } });
    // the short form: no e-mail nor long message
    expect(field("email")).toBeNull();
    fireEvent.submit(form);
    expect(track.sendDemo).not.toHaveBeenCalled();
    expect(form.textContent).toMatch(/aceite a Política de Privacidade/);
    expect(form.querySelector('a[href="/privacidade"]')).toBeTruthy();
    fireEvent.click(field("consent"));
    fireEvent.submit(form);
    await waitFor(() => expect(container.querySelector("#demonstracao").textContent).toMatch(/Recebemos o seu pedido/));
    expect(track.sendDemo).toHaveBeenCalledWith({ name: "Ana Souza", institution: "Faculdade Exemplo", phone: "69 99999-0000", message: "Quantos polos: 2 a 5 polos", consent: true, website: "" });
    fireEvent.click([...container.querySelectorAll("a")].find((a) => /Solicitar demonstração/.test(a.textContent)));
    expect(track.hit).toHaveBeenCalledWith("demo_click");
  });

  it("os botões de demonstração levam ao contato da empresa, e há o caminho para quem já tem acesso", () => {
    const { container } = page();
    const demo = [...container.querySelectorAll("a")].filter((a) => /Solicitar demonstração|Prefiro chamar no WhatsApp/.test(a.textContent));
    expect(demo.length).toBeGreaterThanOrEqual(3);
    demo.forEach((a) => expect(a.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5569999990000\?text=/));
    expect([...container.querySelectorAll('header a[href="/login"]')].some((a) => /Entrar/.test(a.textContent))).toBe(true);
  });

  it("não tem emoji nem contagem regressiva, e preço só na seção de planos e nas perguntas (o simulador mostra só a conta com os números do visitante)", () => {
    const { container } = page();
    const copy = container.cloneNode(true);
    copy.querySelectorAll("style, #planos, #perguntas, #simulador").forEach((s) => s.remove());
    const all = copy.textContent;
    expect(/(?![©®™])\p{Extended_Pictographic}/u.test(all)).toBe(false);
    expect(all).not.toMatch(/R\$\s?\d/);
    expect(all).not.toMatch(/\b\d{1,2}:\d{2}:\d{2}\b|termina em|últimas horas|contagem regressiva|garantia de/i);
  });

  it("nenhum depoimento ou logo aparece sem autorização registrada", () => {
    const { container } = page();
    expect(container.querySelector("#prova")).toBeNull();
  });

  it("os blocos que aparecem ao rolar não ficam escondidos quando a empresa chega depois (primeira visita, sem cache)", () => {
    const tree = (value) => (
      <MemoryRouter initialEntries={["/site"]}>
        <CompanyContext.Provider value={value}><Landing /></CompanyContext.Provider>
      </MemoryRouter>
    );
    const { container, rerender } = render(tree({ company: {}, loaded: false, reload: () => Promise.resolve() }));
    expect(container.querySelectorAll(".sl-rv")).toHaveLength(0);
    rerender(tree({ company, loaded: true, reload: () => Promise.resolve() }));
    return new Promise((done) => setTimeout(done, 0)).then(() => {
      const blocks = [...container.querySelectorAll(".sl-rv")];
      expect(blocks.length).toBeGreaterThan(10);
      expect(blocks.filter((b) => !b.classList.contains("in"))).toHaveLength(0);
    });
  });

  it("com movimento reduzido a página avisa o CSS, e o estilo para as animações e o aperto dos botões", () => {
    setMotion(true);
    const { container } = page();
    expect(container.querySelector("main").classList.contains("sl-still")).toBe(true);
    expect(landingCss).toMatch(/prefers-reduced-motion:reduce\)\{\.lx-panel\{animation:none\}/);
    // every button answers the touch at once
    expect(landingCss).toMatch(/\.lx-btn:active\{transform:scale\(\.97\)\}/);
  });
});
