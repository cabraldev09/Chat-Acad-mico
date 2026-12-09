import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// O kit comum das telas (T06): cabeçalho, cartão de seção, número-chave, subnavegação e barra de filtros. Cores só dos tokens de
// styles/ui.css (nenhum valor hexadecimal no que é desenhado). Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: [] })), post: vi.fn() } }));

import { PageHeader, SectionCard, SubNav } from "../components/ui";
import StatTile, { StatGrid, deltaOf, statColumns, valueSize } from "../components/ui/StatTile";
import fs from "fs";
import { fileURLToPath } from "url";
import path from "path";
const here = path.dirname(fileURLToPath(import.meta.url));
import FilterBar from "../components/ui/FilterBar";
import { COLORS, useChartTheme } from "../components/charts";
import { ACCENT, SHARE_PALETTE } from "../components/peak";
import { BRAND, KPI_COLOR } from "../components/analytics/kit";

if (!globalThis.ResizeObserver) globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const HEX = /#[0-9a-f]{3,8}\b/i;
const noHex = (container) => expect(container.innerHTML).not.toMatch(HEX);

describe("PageHeader", () => {
  it("título no nível pedido, uma linha de descrição e as ações", () => {
    const { container } = render(<PageHeader level={2} title="Geral" description="Nome da instituição e fuso" actions={<button type="button">Salvar</button>} />);
    expect(screen.getByRole("heading", { level: 2, name: "Geral" })).toBeTruthy();
    expect(screen.getByText("Nome da instituição e fuso")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeTruthy();
    noHex(container);
  });

  it("aceita o nome antigo subtitle e começa no nível 1", () => {
    render(<PageHeader title="Painel" subtitle="O resumo do dia" />);
    expect(screen.getByRole("heading", { level: 1, name: "Painel" })).toBeTruthy();
    expect(screen.getByText("O resumo do dia")).toBeTruthy();
  });
});

describe("SectionCard", () => {
  it("mostra o conteúdo com título e descrição", () => {
    const { container } = render(<SectionCard title="Horário" description="Quando a equipe atende">conteúdo</SectionCard>);
    expect(screen.getByRole("region", { name: "Horário" })).toBeTruthy();
    expect(screen.getByText("Quando a equipe atende")).toBeTruthy();
    expect(screen.getByText("conteúdo")).toBeTruthy();
    noHex(container);
  });

  it("carregando: a forma do que vem, sem o conteúdo", () => {
    render(<SectionCard title="Horário" loading>conteúdo</SectionCard>);
    expect(screen.getByLabelText("Carregando").getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText("conteúdo")).toBeNull();
  });

  it("erro: diz o que houve e tenta de novo", () => {
    const retry = vi.fn();
    render(<SectionCard title="Horário" error="Não foi possível carregar o horário." onRetry={retry}>conteúdo</SectionCard>);
    expect(screen.getByRole("alert").textContent).toMatch(/Não foi possível carregar o horário/);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("conteúdo")).toBeNull();
  });

  it("vazio: diz por que não há nada", () => {
    render(<SectionCard title="Feriados" empty emptyTitle="Nenhum feriado." emptyText="Cadastre o primeiro.">conteúdo</SectionCard>);
    expect(screen.getByText("Nenhum feriado.")).toBeTruthy();
    expect(screen.getByText("Cadastre o primeiro.")).toBeTruthy();
    expect(screen.queryByText("conteúdo")).toBeNull();
  });
});

describe("StatGrid: a faixa de números nunca deixa um sozinho", () => {
  const rows = (n, cols) => Array.from({ length: Math.ceil(n / cols) }, (_, i) => Math.min(cols, n - i * cols));
  it("6 números: 6 colunas quando cabem, senão 3 + 3, senão 2 + 2 + 2", () => {
    expect(statColumns(6, 1180)).toBe(6);
    expect(statColumns(6, 800)).toBe(3);
    expect(statColumns(6, 342)).toBe(2);
  });
  it("7 números: 4 + 3 no computador; 4 números: 4 ou 2 + 2", () => {
    expect(statColumns(7, 1180)).toBe(7);
    expect(statColumns(7, 900)).toBe(4);
    expect(statColumns(4, 900)).toBe(4);
    expect(statColumns(4, 342)).toBe(2);
  });
  it("para qualquer quantidade e largura, a última linha nunca tem um número só", () => {
    for (let n = 2; n <= 8; n += 1) {
      for (let w = 0; w <= 1600; w += 10) {
        const cols = statColumns(n, w);
        expect(cols).toBeGreaterThanOrEqual(1);
        expect(cols).toBeLessThanOrEqual(n);
        if (cols > 1) expect(rows(n, cols).pop()).toBeGreaterThan(1);
      }
    }
  });
  it("a grade diz quantos números tem e quantas colunas usa", () => {
    const { container } = render(<StatGrid>{[1, 2, 3, 4, 5, 6].map((i) => <StatTile key={i} label={`N${i}`} value={i} />)}{false}</StatGrid>);
    const grid = container.querySelector(".ui-stat-grid");
    expect(grid.getAttribute("data-count")).toBe("6");
    expect(grid.getAttribute("data-cols")).toBeTruthy();
    expect(grid.style.gridTemplateColumns).toMatch(/^repeat\(\d, minmax\(0, 1fr\)\)$/);
  });
});

describe("StatTile: o valor não quebra de linha", () => {
  it("valor longo (dinheiro) ganha a fonte menor; curto fica grande", () => {
    expect(valueSize("R$ 5.250,50")).toBe("long");
    expect(valueSize("35")).toBe("normal");
    const { container } = render(<StatTile label="Taxa paga" value="R$ 5.250,50" />);
    expect(container.querySelector(".ui-stat-tile__value").getAttribute("data-size")).toBe("long");
  });
  it("o estilo do valor é nowrap e o tamanho cabe no cartão", () => {
    const css = fs.readFileSync(path.resolve(here, "../styles/ui.css"), "utf8");
    const rule = css.match(/\.ui-stat-tile__value \{[^}]*\}/)[0];
    expect(rule).toMatch(/white-space: nowrap/);
    expect(rule).not.toMatch(/overflow-wrap: anywhere/);
    expect(css).toMatch(/\.ui-stat-tile__value\[data-size="long"\] \{[^}]*font-size: clamp\(/);
  });
});

describe("StatTile", () => {
  it("a variação contra o período anterior", () => {
    expect(deltaOf(120, 100)).toBe(20);
    expect(deltaOf(80, 100)).toBe(-20);
    expect(deltaOf(5, 0)).toBeNull();
    expect(deltaOf(null, 10)).toBeNull();
  });

  it("número grande com separador, variação boa em verde e linha dos últimos dias", () => {
    const { container } = render(<StatTile label="Matrículas" value={1234} delta={12} spark={[1, 3, 2, 5]} />);
    expect(screen.getByText("Matrículas")).toBeTruthy();
    expect(container.querySelector(".ui-stat-tile__value").textContent).toBe("1.234");
    expect(container.querySelector(".ui-delta").getAttribute("data-tone")).toBe("good");
    expect(container.querySelector(".ui-delta").textContent).toMatch(/\+12%/);
    expect(screen.getByTestId("stat-spark")).toBeTruthy();
    noHex(container);
  });

  it("quando subir é ruim (tempo de espera), a alta fica vermelha; sem valor, um travessão", () => {
    const { container } = render(<StatTile label="Espera" value={null} delta={8} upIsGood={false} />);
    expect(container.querySelector(".ui-delta").getAttribute("data-tone")).toBe("bad");
    expect(container.querySelector(".ui-stat-tile__value").textContent).toBe("—");
  });

  it("carregando: sem número e sem variação", () => {
    const { container } = render(<StatTile label="Leads" value={10} delta={3} loading />);
    expect(screen.getByLabelText("Carregando")).toBeTruthy();
    expect(container.querySelector(".ui-stat-tile__value")).toBeNull();
    expect(container.querySelector(".ui-delta")).toBeNull();
  });
});

describe("SubNav", () => {
  const items = [["geral", "Visão geral"], ["atendimento", "Atendimento", 3], ["funil", "Funil"], ["equipe", "Equipe"], ["cursos", "Cursos"], ["polos", "Polos"]];

  it("marca a aberta e troca ao tocar", () => {
    const change = vi.fn();
    const { container } = render(<SubNav items={items} value="atendimento" onChange={change} label="Partes do painel" />);
    expect(screen.getByRole("navigation", { name: "Partes do painel" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Atendimento/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "Funil" }).getAttribute("aria-current")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Funil" }));
    expect(change).toHaveBeenCalledWith("funil");
    noHex(container);
  });

  it("sem espaço (celular), rola só a própria barra para mostrar a aberta, nunca a página", () => {
    const pageScroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const intoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = intoView;
    const sw = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth");
    const cw = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
    const rect = HTMLElement.prototype.getBoundingClientRect;
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get() { return this.classList.contains("ui-subnav") ? 900 : 0; } });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get() { return this.classList.contains("ui-subnav") ? 358 : 0; } });
    HTMLElement.prototype.getBoundingClientRect = function r() {
      if (this.classList.contains("ui-subnav")) return { left: 16, right: 374, width: 358, top: 0, bottom: 40, height: 40 };
      if (this.getAttribute("aria-current") === "page") return { left: 700, right: 800, width: 100, top: 0, bottom: 40, height: 40 };
      return { left: 0, right: 0, width: 0, top: 0, bottom: 0, height: 0 };
    };
    try {
      render(<SubNav items={items} value="polos" onChange={() => {}} />);
      const bar = screen.getByTestId("subnav");
      expect(bar.className).toContain("ui-subnav");
      expect(bar.scrollLeft).toBeGreaterThan(0);
      expect(intoView).not.toHaveBeenCalled();
      expect(pageScroll).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = original;
      HTMLElement.prototype.getBoundingClientRect = rect;
      if (sw) Object.defineProperty(HTMLElement.prototype, "scrollWidth", sw); else delete HTMLElement.prototype.scrollWidth;
      if (cw) Object.defineProperty(HTMLElement.prototype, "clientWidth", cw); else delete HTMLElement.prototype.clientWidth;
      pageScroll.mockRestore();
    }
  });
});

describe("FilterBar", () => {
  const theme = createTheme({});
  it("período e polo; com um polo só, não pergunta o polo", () => {
    const onPolo = vi.fn();
    const { container, rerender } = render(
      <ThemeProvider theme={theme}><FilterBar period={{ range: "month" }} onPeriod={() => {}} polos={[{ id: 1, name: "Polo Centro" }, { id: 2, name: "Polo Norte" }]} polo={null} onPolo={onPolo} /></ThemeProvider>
    );
    expect(screen.getByRole("group", { name: "Filtros" })).toBeTruthy();
    const select = screen.getByLabelText("Polo");
    expect(select.value).toBe("");
    expect(select.options[0].textContent).toBe("Todos os polos");
    fireEvent.change(select, { target: { value: "2" } });
    expect(onPolo).toHaveBeenCalledWith(2);
    noHex(container);
    rerender(<ThemeProvider theme={theme}><FilterBar period={{ range: "month" }} onPeriod={() => {}} polos={[{ id: 1, name: "Polo Centro" }]} polo={null} onPolo={onPolo} /></ThemeProvider>);
    expect(screen.queryByLabelText("Polo")).toBeNull();
  });
});

describe("cores dos gráficos vêm dos tokens", () => {
  it("useChartTheme, as paletas e as cores dos painéis não têm valor fixo", () => {
    let t = null;
    const Probe = () => { t = useChartTheme(); return null; };
    render(<ThemeProvider theme={createTheme({ palette: { type: "dark" } })}><Probe /></ThemeProvider>);
    expect(t.dark).toBe(true);
    const all = JSON.stringify({ t, COLORS, ACCENT, SHARE_PALETTE, BRAND, KPI_COLOR });
    expect(all).not.toMatch(HEX);
    expect(COLORS.brand).toBe("var(--brand)");
    expect(SHARE_PALETTE[0]).toBe("var(--share-1)");
  });
});
