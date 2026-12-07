import React from "react";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter, Route, Switch } from "react-router-dom";

import { CompanyContext } from "../context/Company/CompanyContext";
import Landing, { PlansPage, TopicRoute } from "../pages/Site/Landing";
import { TOPICS } from "../pages/Site/topics";
import { COMPARE, FULL, PLANS } from "../pages/Site/pricing";
import { TOPIC_META, siteHtml } from "../pages/Site/meta";

const here = dirname(fileURLToPath(import.meta.url));
import { pageTransition } from "../pages/Site/motion";

vi.mock("../pages/Site/track", () => ({ countVisit: vi.fn(), hit: vi.fn(), sendDemo: vi.fn(() => Promise.resolve({ data: { ok: true } })) }));

const company = { name: "Plataforma Ingressa", legalName: "Empresa Teste", supportPhone: "69999990000", supportEmail: "contato@exemplo.com" };
const setMotion = (reduce) => {
  window.matchMedia = (q) => ({ matches: reduce && /reduce/.test(q), media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
};

const app = (at) => render(
  <MemoryRouter initialEntries={[at]}>
    <CompanyContext.Provider value={{ company, loaded: true, reload: () => Promise.resolve() }}>
      <Switch>
        <Route exact path="/site" component={Landing} />
        <Route exact path="/site/planos" component={PlansPage} />
        <Route exact path="/site/:tema" component={TopicRoute} />
      </Switch>
    </CompanyContext.Provider>
  </MemoryRouter>
);

beforeEach(() => { setMotion(false); window.scrollTo = () => {}; Element.prototype.scrollTo = function scrollTo() {}; delete document.startViewTransition; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const SLUGS = ["captacao", "whatsapp", "cobranca", "alunos", "gestao"];

describe("site: menu Recursos", () => {
  it("abre com o clique, mostra os cinco assuntos e fecha com Esc devolvendo o foco", () => {
    const { container } = app("/site");
    const btn = container.querySelector("header button.st-mega-btn");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const links = [...container.querySelectorAll("#st-mega a.st-mega-item")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(SLUGS.map((s) => `/site/${s}`));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(btn);
  });

  it("abre ao passar o mouse e a prévia acompanha o assunto em foco", () => {
    vi.useFakeTimers();
    const { container } = app("/site");
    const wrap = container.querySelector(".st-mega-wrap");
    fireEvent.mouseEnter(wrap);
    vi.advanceTimersByTime(200);
    const btn = container.querySelector("header button.st-mega-btn");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const items = container.querySelectorAll("#st-mega a.st-mega-item");
    fireEvent.mouseEnter(items[2]);
    expect(container.querySelector(".st-mega-prev h3").textContent).toBe(TOPICS[2].title);
    fireEvent.focus(items[4]);
    expect(container.querySelector(".st-mega-prev h3").textContent).toBe(TOPICS[4].title);
  });

  it("os links antigos do topo continuam (diferenciais e análises) e há o link dos planos", () => {
    const { container } = app("/site");
    expect(container.querySelector('header a[href="/site#diferenciais"]')).toBeTruthy();
    expect(container.querySelector('header a[href="/site#analises"]')).toBeTruthy();
    expect(container.querySelector('header a[href="/site/planos"]')).toBeTruthy();
  });
});

describe("site: páginas por assunto", () => {
  it.each(SLUGS)("/site/%s tem título, itens, passos, perguntas e os outros quatro assuntos", (slug) => {
    const t = TOPICS.find((x) => x.slug === slug);
    const { container } = app(`/site/${slug}`);
    expect(container.querySelector("main h1").textContent).toBe(t.h1);
    expect(container.querySelectorAll(".sl-tp-feat article").length).toBe(t.items.length);
    expect(container.querySelectorAll(".sl-tp-steps li").length).toBe(t.steps.length);
    expect(container.querySelectorAll(".sl-tp-faq details").length).toBe(t.faq.length);
    const others = [...container.querySelectorAll(".sl-tp-more a")].map((a) => a.getAttribute("href"));
    expect(others).toEqual(SLUGS.filter((s) => s !== slug).map((s) => `/site/${s}`));
    expect(document.title).toBe(TOPIC_META[slug].title);
  });

  it("assunto que não existe volta para o site", () => {
    const { container } = app("/site/nao-existe");
    expect(container.querySelector("#plataforma")).toBeTruthy();
  });

  it("as abas da página inicial levam à página do assunto", () => {
    const { container } = app("/site");
    const link = container.querySelector("#plataforma .sl-ax-card a.sl-ax-more");
    expect(link.getAttribute("href")).toBe("/site/captacao");
  });

  it("os textos não usam emoji nem prometem número, prazo ou bolsa inventados", () => {
    const all = JSON.stringify(TOPICS.map(({ Icon, items, ...rest }) => ({ ...rest, items: items.map((i) => i.slice(1)) })));
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(all).not.toMatch(/garantid|\d+\s?%|em \d+ dias/i);
  });
});

describe("site: troca de página com transição", () => {
  it("sem a API do navegador, a troca acontece na hora", () => {
    const go = vi.fn();
    pageTransition(go);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("com a API, a troca roda dentro da transição", () => {
    const go = vi.fn();
    document.startViewTransition = vi.fn((cb) => { cb(); return { finished: Promise.resolve() }; });
    pageTransition(go);
    expect(document.startViewTransition).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("com movimento reduzido, não anima", () => {
    setMotion(true);
    const go = vi.fn();
    document.startViewTransition = vi.fn();
    pageTransition(go);
    expect(document.startViewTransition).not.toHaveBeenCalled();
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("clicar num assunto do menu abre a página dele sem recarregar", () => {
    const { container } = app("/site");
    fireEvent.click(container.querySelector("header button.st-mega-btn"));
    fireEvent.click(container.querySelector('#st-mega a[href="/site/cobranca"]'));
    expect(container.querySelector("main h1").textContent).toBe(TOPICS.find((t) => t.slug === "cobranca").h1);
  });
});

describe("site: planos", () => {
  const doc = readFileSync(join(here, "../../../docs/PLANOS.md"), "utf8");

  it("os valores batem com o docs/PLANOS.md", () => {
    PLANS.forEach((p) => {
      const row = doc.split("\n").find((l) => l.startsWith(`| ${p.name} |`));
      expect(row).toBeTruthy();
      expect(row).toContain(`R$ ${p.price}`);
      expect(row).toContain(`R$ ${p.setup}`);
    });
    expect(doc).toMatch(new RegExp(`\\| ${FULL.name} \\| R\\$ ${FULL.from.replace(".", "\\.")}`));
  });

  it("a página inicial mostra os cartões e leva à comparação completa", () => {
    const { container } = app("/site");
    const sec = container.querySelector("#precos");
    expect(sec.querySelectorAll(".sl-pr").length).toBe(PLANS.length);
    expect(sec.querySelector('a[href="/site/planos"]')).toBeTruthy();
    expect(container.querySelector("#contratacao")).toBeNull();
  });

  it("a página de planos tem a tabela comparando os quatro planos, com cada linha completa", () => {
    const { container } = app("/site/planos");
    const table = container.querySelector("table.sl-cmp");
    expect([...table.querySelectorAll("thead th")].slice(1).map((th) => th.textContent)).toEqual([...PLANS.map((p) => p.name), FULL.name]);
    COMPARE.forEach((g) => g.rows.forEach((r) => expect(r[1]).toHaveLength(PLANS.length + 1)));
    expect(table.querySelectorAll("tbody tr.grp").length).toBe(COMPARE.length);
  });
});

describe("site: prévia dos links das páginas por assunto", () => {
  it("cada assunto tem título e descrição próprios no html do build", () => {
    const INDEX = "<html><head><title>x</title></head><body></body></html>";
    SLUGS.forEach((s) => {
      const html = siteHtml(INDEX, "https://ingressa.site", TOPIC_META[s], `/site/${s}`);
      expect(html).toContain(`<title>${TOPIC_META[s].title}</title>`);
      expect(html).toContain(`<link rel="canonical" href="https://ingressa.site/site/${s}" />`);
    });
  });

  it("o vercel.json serve o html de cada assunto e o dos planos", () => {
    const v = JSON.parse(readFileSync(join(here, "../../vercel.json"), "utf8"));
    [...SLUGS, "planos"].forEach((s) => {
      expect(v.rewrites.some((r) => r.source === `/site/${s}` && r.destination === `/site-${s}.html`)).toBe(true);
    });
    // the catch-all stays last
    expect(v.rewrites[v.rewrites.length - 1].source).toBe("/(.*)");
  });
});

describe("site: painel fechado de verdade", () => {
  it("o estilo do painel respeita o atributo hidden (senão ele fica aberto na tela)", () => {
    const src = readFileSync(join(here, "../pages/Site/Shell.js"), "utf8");
    expect(src).toMatch(/\.st-mega\[hidden\]\{display:none\}/);
  });
});

describe("site: faixas noturnas", () => {
  it("o topo, os canais e o fechamento têm o céu com as luzes, e a página tem a linha de progresso", () => {
    const { container } = app("/site");
    ["#inicio", "#recursos", "#comecar"].forEach((id) => {
      const sec = container.querySelector(id);
      expect(sec.querySelector(".sl-sky")).toBeTruthy();
      expect(sec.querySelector(".sl-sky").getAttribute("aria-hidden")).toBe("true");
    });
    expect(container.querySelector("#inicio").className).toContain("dk");
    expect(container.querySelector(".sl-prog")).toBeTruthy();
  });

  it("o topo escuro sobe por trás do menu: o main do site não corta o que passa para cima", () => {
    const src = readFileSync(join(here, "../pages/Site/site.css.js"), "utf8");
    expect(src).toMatch(/main\.sl\{overflow-x:clip!important;overflow-y:visible\}/);
  });

  it("a página de um assunto também abre com o céu", () => {
    const { container } = app("/site/gestao");
    expect(container.querySelector(".sl-tp-hero.dk .sl-sky")).toBeTruthy();
  });
});

describe("site: destaques da página inteira escura", () => {
  it("as análises falam da segunda graduação, da transferência, do Portal do Aluno e de como isso soma na retenção", () => {
    const { container } = app("/site");
    const text = container.querySelector("#analises").textContent;
    expect(text).toMatch(/segunda graduação/i);
    expect(text).toMatch(/transferência/i);
    expect(text).toMatch(/Portal do Aluno/);
    expect(text).toMatch(/soma na retenção/i);
    expect(container.querySelectorAll("#analises .sl-keep-g li").length).toBe(4);
  });

  it("as automações mostram tudo e filtram por área", () => {
    const { container } = app("/site");
    const sec = container.querySelector("#automacoes");
    const titles = () => [...sec.querySelectorAll(".sl-au-c h3")].map((h) => h.textContent);
    expect(titles().length).toBe(9);
    ["Página de captação que cai direto no CRM", "Proposta personalizada até o fim do curso", "Follow-up e recuperação de lead", "Avisos de provas, atividades e em massa", "Cobrança automatizada e mais renda para o polo e o consultor", "Metas que dão propósito ao time", "Gestão dos polos", "Cursos mais vendidos", "Origem dos leads"].forEach((t) => expect(titles()).toContain(t));
    sec.querySelectorAll(".sl-au-c").forEach((c) => expect(c.querySelector(".sl-au-vis .sl-au-scn")).toBeTruthy());
    const gestao = [...sec.querySelectorAll(".sl-au-tabs button")].find((b) => b.textContent === "Gestão");
    fireEvent.click(gestao);
    expect(gestao.getAttribute("aria-pressed")).toBe("true");
    expect(titles()).toEqual(["Metas que dão propósito ao time", "Gestão dos polos", "Cursos mais vendidos", "Origem dos leads"]);
    sec.querySelectorAll(".sl-au-scn").forEach((s) => expect(s.getAttribute("aria-hidden")).toBe("true"));
  });

  it("as postagens automáticas têm a sua seção, com o Instagram e o Facebook", () => {
    const { container } = app("/site");
    const sec = container.querySelector("#postagens");
    expect(sec.querySelector("h2").textContent).toMatch(/Postagens automáticas/);
    expect(sec.querySelector('img[alt="Instagram"], [aria-label="Instagram"]') || sec.innerHTML.match(/Instagram/)).toBeTruthy();
    expect(sec.textContent).toMatch(/Facebook/);
    expect(sec.querySelector(".sl-so-vis").getAttribute("aria-hidden")).toBe("true");
    expect(sec.querySelector(".sl-so-vis").textContent).toMatch(/Exemplo ilustrativo/);
  });

  it("os textos novos não têm emoji nem valor em reais", () => {
    const { container } = app("/site");
    const text = ["#automacoes", "#postagens", "#analises"].map((id) => container.querySelector(id).textContent).join(" ");
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(text).not.toMatch(/R\$\s?\d/);
  });

  it("a página inteira fica escura só no modo noite, e os quadros desenhados continuam claros", () => {
    const src = readFileSync(join(here, "../pages/Site/site.css.js"), "utf8");
    expect(src).toContain(".sl-night main.sl{--ink:var(--h-fff);");
    expect(src).toContain(":is(.sl-dsc,.sl-tp-art");
    expect(src).toContain(".sl-night .st-foot{--ink:var(--h-fff);");
    expect(src).not.toMatch(/(^|\n)main\.sl\{--ink/);
  });

  it("de dia a página é clara; o botão do topo liga o modo noite e guarda a escolha", () => {
    window.localStorage.removeItem("site-tema");
    const { container } = app("/site");
    const root = container.querySelector(".st-root");
    expect(root.className).not.toContain("sl-night");
    const btn = container.querySelector("header button.st-theme");
    expect(btn.getAttribute("aria-label")).toBe("Ativar o modo noite");
    fireEvent.click(btn);
    expect(root.className).toContain("sl-night");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(window.localStorage.getItem("site-tema")).toBe("noite");
    fireEvent.click(btn);
    expect(root.className).not.toContain("sl-night");
    window.localStorage.removeItem("site-tema");
  });

  it("segue o modo noite do aparelho quando a pessoa ainda não escolheu", () => {
    window.localStorage.removeItem("site-tema");
    window.matchMedia = (q) => ({ matches: /dark/.test(q), media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    const { container } = app("/site");
    expect(container.querySelector(".st-root").className).toContain("sl-night");
  });
});
