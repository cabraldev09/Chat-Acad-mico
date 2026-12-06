import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";

import Proof from "../pages/Site/sections/Proof";
import { LOGOS, TESTIMONIALS, usable } from "../pages/Site/proof";

// The proof of the /site (testimonials and logos of institutions) shows only real content that the institution authorized: nothing invented.
afterEach(cleanup);

const quote = { quote: "Os leads da madrugada passaram a ser respondidos na hora.", name: "Maria Souza", role: "Coordenadora comercial", institution: "Faculdade Real", authorizedAt: "2026-12-01" };
const logo = { name: "Faculdade Real", src: "/logo-real.png", authorizedAt: "2026-12-01" };

describe("prova do /site", () => {
  it("começa vazia: nenhum depoimento ou logo inventado", () => {
    expect(usable(TESTIMONIALS)).toEqual([]);
    expect(usable(LOGOS)).toEqual([]);
  });

  it("só vale o que tem a data da autorização e os campos completos", () => {
    expect(usable([quote])).toEqual([quote]);
    expect(usable([{ ...quote, authorizedAt: "" }])).toEqual([]);
    expect(usable([{ ...quote, authorizedAt: "ontem" }])).toEqual([]);
    expect(usable([{ ...quote, institution: " " }])).toEqual([]);
    expect(usable([{ ...quote, quote: "Bom." }])).toEqual([]);
    expect(usable([logo])).toEqual([logo]);
    expect(usable([{ ...logo, src: "" }])).toEqual([]);
    expect(usable([{ ...logo, authorizedAt: undefined }])).toEqual([]);
  });

  it("sem conteúdo autorizado a seção não aparece", () => {
    const { container } = render(<Proof />);
    expect(container.innerHTML).toBe("");
    const { container: other } = render(<Proof testimonials={[{ ...quote, authorizedAt: "" }]} logos={[{ ...logo, authorizedAt: "" }]} />);
    expect(other.innerHTML).toBe("");
  });

  it("com conteúdo autorizado mostra o depoimento com quem disse e os logos com o nome", () => {
    const { container } = render(<Proof testimonials={[quote]} logos={[logo]} />);
    const sec = container.querySelector("section#prova");
    expect(sec).toBeTruthy();
    expect(sec.querySelector("blockquote").textContent).toContain(quote.quote);
    expect(sec.textContent).toContain("Maria Souza");
    expect(sec.textContent).toContain("Coordenadora comercial");
    expect(sec.textContent).toContain("Faculdade Real");
    expect(sec.querySelector('img[src="/logo-real.png"]').getAttribute("alt")).toBe("Faculdade Real");
  });

  it("só logos, sem depoimento, também aparece", () => {
    const { container } = render(<Proof testimonials={[]} logos={[logo]} />);
    expect(container.querySelector("section#prova img")).toBeTruthy();
    expect(container.querySelector("blockquote")).toBeNull();
  });
});
