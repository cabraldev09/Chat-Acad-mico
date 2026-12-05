import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { CompanyContext } from "../context/Company/CompanyContext";
import Landing from "../pages/Site/Landing";
import * as track from "../pages/Site/track";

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

const activeStep = (c) => (c.querySelector('#como-funciona [aria-current="step"]') || {}).textContent || "";

beforeEach(() => { setMotion(false); window.scrollTo = () => {}; Element.prototype.scrollTo = function scrollTo() {}; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("página pública de vendas (/site)", () => {
  it("os cartões dos canais abrem e fecham com o botão +", () => {
    const { container } = page();
    const card = container.querySelector("#recursos .sl-big");
    const btn = card.querySelector(".sl-plus");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(card.querySelector(".sl-big-more").hidden).toBe(false);
    expect(card.querySelector(".sl-big-more a").textContent).toBe("Ver na demonstração");
    fireEvent.click(btn);
    expect(card.querySelector(".sl-big-more").hidden).toBe(true);
  });

  it("a linha dos canais é decoração e o título diz o que ela mostra", () => {
    const { container } = page();
    expect(container.querySelector(".sl-orbit-mini").getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("#integracoes h2").textContent).toMatch(/visão, ritmo e controle/);
  });

  it("a faixa do funil mostra os quatro recursos e o CRM desenhado, sem captura de tela", () => {
    const { container } = page();
    const sec = container.querySelector("#funil");
    expect(sec.querySelector("h2").textContent).toMatch(/Todo o funil, em um único lugar/);
    expect(sec.querySelectorAll(".sl-fun-list li")).toHaveLength(4);
    expect(sec.querySelector(".sl-board").getAttribute("aria-hidden")).toBe("true");
    expect(sec.querySelectorAll("img:not(.sl-fun-bg)")).toHaveLength(0);
    expect(sec.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
  });

  it("o selo do funil tem texto acessível e os ícones de vidro são só decoração", () => {
    const { container } = page();
    const sec = container.querySelector("#funil");
    expect(sec.querySelector(".sl-seal").getAttribute("aria-label")).toMatch(/Funil/);
    expect(sec.querySelector(".sl-seal textPath").textContent).toMatch(/FUNIL/);
    const icons = [...container.querySelectorAll(".sl-gi")];
    expect(icons.length).toBeGreaterThan(4);
    icons.forEach((i) => expect(i.getAttribute("aria-hidden")).toBe("true"));
  });

  it("tem as seções na ordem da página nova", () => {
    const { container } = page();
    const ids = [...container.querySelectorAll("main section[id]")].map((s) => s.id);
    expect(ids).toEqual(["inicio", "integracoes", "plataforma", "assistente", "na-pratica", "recursos", "diferenciais", "analises", "funil", "produto", "como-funciona", "seguranca", "precos", "demonstracao", "perguntas", "comecar"]);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  it("fala com o mantenedor de polo e usa o nome Plataforma Ingressa, sem o nome antigo", () => {
    const { container } = page();
    const text = container.textContent;
    expect(container.querySelector("#plataforma").textContent).toMatch(/mantém um polo de EAD e semipresencial/);
    expect(container.querySelector("#inicio").textContent).toMatch(/Plataforma Ingressa para polos de EAD e semipresencial/);
    expect(container.querySelector("footer").textContent).toMatch(/mantenedores de polo de faculdade EAD e semipresencial/);
    expect(text).not.toMatch(/Chat Acadêmico/);
  });

  it("a seção do mantenedor é um índice: as cinco áreas levam cada uma à sua faixa", () => {
    const { container } = page();
    const links = [...container.querySelectorAll("#plataforma .sl-ab2-area")];
    expect(links.map((l) => l.querySelector("b").textContent)).toEqual(["Atendimento com IA", "Canais e campanhas", "Proposta e matrícula", "Alunos e tutoria", "Gestão do polo"]);
    links.forEach((l) => expect(container.querySelector(`main section${l.getAttribute("href")}`)).toBeTruthy());
  });

  it("cada assunto aparece na sua faixa, uma vez", () => {
    const { container } = page();
    const text = (id) => container.querySelector(`#${id}`).textContent;
    expect(text("assistente")).toMatch(/copiloto/);
    expect(text("recursos")).toMatch(/QR Code/);
    expect(text("analises")).toMatch(/Rematrícula/);
    expect(text("analises")).toMatch(/Boletos de cada polo/);
    expect(text("funil")).toMatch(/Metas e ritmo do polo/);
    expect(container.querySelector("#contratacao")).toBeNull();
    // the real screens are only in "Por dentro do sistema"
    const shots = [...container.querySelectorAll("main img")].filter((i) => /\.webp/.test(i.getAttribute("src") || "") && !/3d|glass/i.test(i.getAttribute("src")));
    shots.forEach((i) => expect(i.closest("#produto")).toBeTruthy());
  });

  it("a taxa de matrícula mostra só a conta do consultor e a do polo, com os 7,82% da plataforma", () => {
    const { container } = page();
    const fee = container.querySelector(".sl-fee").textContent;
    expect(fee).toContain("Conta do consultor");
    expect(fee).toContain("Conta do polo");
    expect(fee).not.toMatch(/Conta da instituição/);
    expect(fee).toMatch(/7,82%/);
    expect(container.querySelector("#diferenciais").textContent).toMatch(/polo decide se repassa um valor ao consultor/);
  });

  it("destaca os diferenciais que o sistema tem de verdade: proposta, previsão até o fim do curso, taxa com repasse e grades", () => {
    const { container } = page();
    const dif = container.querySelector("#diferenciais");
    const titles = [...dif.querySelectorAll("h3")].map((h) => h.textContent);
    expect(titles).toHaveLength(4);
    expect(titles[0]).toMatch(/proposta/i);
    expect(titles[1]).toMatch(/fim do curso/i);
    expect(titles[2]).toMatch(/taxa de matrícula/i);
    expect(titles[3]).toMatch(/grade/i);
    // the split goes to the consultant's own account and the rest to the polo's
    expect(dif.textContent).toMatch(/conta do consultor/i);
    expect(dif.textContent).toMatch(/conta do polo/i);
    expect(dif.textContent).not.toMatch(/conta da instituição/i);
    expect(container.querySelector('header a[href="/site#diferenciais"]')).toBeTruthy();
    const faq = [...container.querySelectorAll("#perguntas button")].map((b) => b.textContent);
    expect(faq.some((q) => /taxa de matrícula/i.test(q))).toBe(true);
    expect(faq.some((q) => /quanto o aluno vai pagar/i.test(q))).toBe(true);
  });

  it("a galeria mostra a tela real da proposta, com dados de exemplo", () => {
    const { container } = page();
    const tabs = [...container.querySelectorAll("#produto [role=tab]")].map((t) => t.textContent);
    expect(tabs[1]).toMatch(/^Proposta/);
    const img = [...container.querySelectorAll("#produto img")].find((i) => /proposta/i.test(i.getAttribute("alt")));
    expect(img).toBeTruthy();
    fireEvent.click(container.querySelectorAll("#produto [role=tab]")[1]);
    expect(container.querySelector("#produto .sl-gal-cap").textContent).toMatch(/dados de exemplo/i);
  });

  it("o leitor de tela lê o texto dos diferenciais, não as cenas desenhadas nem os cartões repetidos da faixa", () => {
    const { container } = page();
    const dif = container.querySelector("#diferenciais");
    const scenes = [...dif.querySelectorAll(".sl-dif-vis")];
    expect(scenes).toHaveLength(4);
    scenes.forEach((s) => expect(s.getAttribute("aria-hidden")).toBe("true"));
    // the strips that only repeat words are hidden from the reader, and the copy of the examples that closes the loop too
    expect(container.querySelector("#integracoes .sl-marq").getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("#na-pratica .sl-tst-copy").getAttribute("aria-hidden")).toBe("true");
  });

  it("o pedido de demonstração vai pelo formulário, com o aceite da privacidade, e a página conta a visita e o clique", async () => {
    const { container } = page();
    expect(track.countVisit).toHaveBeenCalled();
    const form = container.querySelector("#demonstracao form");
    const field = (name) => form.querySelector(`[name="${name}"]`);
    // the field hidden from people (robots fill it) is out of sight and out of the keyboard
    expect(field("website").closest("[aria-hidden='true']")).toBeTruthy();
    expect(field("website").getAttribute("tabindex")).toBe("-1");
    fireEvent.change(field("name"), { target: { value: "Ana Souza" } });
    fireEvent.change(field("institution"), { target: { value: "Faculdade Exemplo" } });
    fireEvent.change(field("phone"), { target: { value: "69 99999-0000" } });
    // without the agreement it does not send
    fireEvent.submit(form);
    expect(track.sendDemo).not.toHaveBeenCalled();
    expect(form.textContent).toMatch(/aceite a Política de Privacidade/);
    expect(form.querySelector('a[href="/privacidade"]')).toBeTruthy();
    fireEvent.click(field("consent"));
    fireEvent.submit(form);
    await waitFor(() => expect(container.querySelector("#demonstracao").textContent).toMatch(/Recebemos o seu pedido/));
    expect(track.sendDemo).toHaveBeenCalledWith({ name: "Ana Souza", institution: "Faculdade Exemplo", phone: "69 99999-0000", email: "", message: "", consent: true, website: "" });
    // a click on any "Solicitar demonstração" counts
    fireEvent.click([...container.querySelectorAll("a")].find((a) => /Solicitar demonstração/.test(a.textContent)));
    expect(track.hit).toHaveBeenCalledWith("demo_click");
  });

  it("os botões de demonstração levam ao contato da empresa, e há o caminho para quem já tem acesso", () => {
    const { container } = page();
    const demo = [...container.querySelectorAll("a")].filter((a) => /Solicitar demonstração/.test(a.textContent));
    expect(demo.length).toBeGreaterThanOrEqual(3);
    demo.forEach((a) => expect(a.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5569999990000\?text=/));
    expect([...container.querySelectorAll('a[href="/login"]')].some((a) => /Já tenho acesso/.test(a.textContent))).toBe(true);
  });

  it("não tem emoji nem contagem regressiva, e preço só na seção de planos e nas perguntas", () => {
    const { container } = page();
    // what the person reads (the CSS in <style> is not text of the page)
    const copy = container.cloneNode(true);
    copy.querySelectorAll("style").forEach((s) => s.remove());
    const text = copy.textContent;
    // © ® ™ are typography, not emoji
    expect(/(?![©®™])\p{Extended_Pictographic}/u.test(text)).toBe(false);
    copy.querySelectorAll("#precos, #perguntas").forEach((s) => s.remove());
    expect(copy.textContent).not.toMatch(/R\$\s?\d/);
    expect(text).not.toMatch(/\b\d{1,2}:\d{2}:\d{2}\b|termina em|últimas horas|contagem regressiva/i);
  });

  it("os planos: três cartões com o do meio em destaque, o Gestão Completa e o que está em construção marcado como Em breve", () => {
    const { container } = page();
    const sec = container.querySelector("#precos");
    const cards = [...sec.querySelectorAll(".sl-pr")];
    expect(cards.map((c) => c.querySelector("h3").textContent)).toEqual(["Essencial", "Profissional", "Avançado"]);
    expect(cards[1].classList.contains("hot")).toBe(true);
    expect(cards[1].textContent).toMatch(/Mais escolhido/);
    expect(cards.map((c) => c.querySelector(".sl-pr-price b").textContent)).toEqual(["497", "997", "1.897"]);
    cards.forEach((c) => expect(c.querySelector("a").getAttribute("href")).toMatch(/^https:\/\/wa\.me\//));
    expect(sec.querySelector(".sl-pr-full h3").textContent).toBe("Gestão Completa");
    const soon = [...sec.querySelectorAll(".sl-soon li")];
    expect(soon).toHaveLength(6);
    soon.forEach((li) => expect(li.textContent).toMatch(/Em breve/));
    expect(sec.textContent).toMatch(/7,82%/);
  });

  it("os passos de Como funciona avançam sozinhos, e o mouse leva a barra até o passo", () => {
    vi.useFakeTimers();
    const { container } = page();
    expect(activeStep(container)).toMatch(/Conecte seus canais/);
    act(() => { vi.advanceTimersByTime(6000); });
    expect(activeStep(container)).toMatch(/Ensine a assistente/);
    const last = [...container.querySelectorAll("#como-funciona button")].find((b) => /Acompanhe e melhore/.test(b.textContent));
    fireEvent.mouseEnter(last);
    expect(activeStep(container)).toMatch(/Acompanhe e melhore/);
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

  it("com movimento reduzido nada anda sozinho e a página avisa o CSS", () => {
    setMotion(true);
    vi.useFakeTimers();
    const { container } = page();
    expect(container.querySelector("main").classList.contains("sl-still")).toBe(true);
    act(() => { vi.advanceTimersByTime(30000); });
    expect(activeStep(container)).toMatch(/Conecte seus canais/);
  });
});
