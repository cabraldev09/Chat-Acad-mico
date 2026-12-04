import React from "react";
import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import BrandLoader from "../components/BrandLoader";
import BackdropLoading from "../components/BackdropLoading";
import { brandIconSvg, iconColor } from "../utils/brandIcon";
import { ARROW, BALLOON } from "../components/ProductMark";

afterEach(cleanup);

describe("carregamento da marca", () => {
  it("diz Carregando a quem usa leitor de tela, nas três formas", () => {
    render(<><BrandLoader /><BrandLoader inline size={16} label="Enviando" /><BackdropLoading /></>);
    const all = screen.getAllByRole("status");
    expect(all.map((n) => n.getAttribute("aria-label"))).toEqual(["Carregando", "Enviando", "Carregando"]);
    expect(all[2].className).toContain("bl-screen");
  });

  it("o ícone do navegador usa a cor da empresa e recusa valor que não é cor", () => {
    expect(brandIconSvg(iconColor("#1a7f37"))).toContain('fill="#1a7f37"');
    expect(iconColor("red;background:url(x)")).toBe("#0B4279");
    expect(iconColor("")).toBe("#0B4279");
  });

  it("o ícone é a marca do produto (balão com a seta), com a seta na cor da empresa", () => {
    const svg = brandIconSvg("#1a7f37");
    expect(svg).toContain(BALLOON);
    expect(svg).toContain(ARROW);
    expect(svg).toContain('stroke="#1a7f37"');
    expect(svg).not.toMatch(/stroke-dasharray/);
    // maskable: the drawing inside the safe circle, no rounded corners
    expect(brandIconSvg("#1a7f37", { maskable: true })).toContain('rx="0"');
  });
});
