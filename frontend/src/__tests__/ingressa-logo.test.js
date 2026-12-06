import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import IngressaLogo from "../components/IngressaLogo";

describe("logo da Ingressa", () => {
  it("símbolo e nome, com o nome 'Ingressa' para leitor de tela", () => {
    const { container, getByRole } = render(<IngressaLogo />);
    expect(getByRole("img").getAttribute("aria-label")).toBe("Ingressa");
    expect(container.querySelector("img")).toBeTruthy();
    expect(container.textContent).toBe("ingressa");
  });
  it("text={false}: só o símbolo; tom branco usa o símbolo branco", () => {
    const a = render(<IngressaLogo text={false} />);
    expect(a.container.textContent).toBe("");
    const b = render(<IngressaLogo tone="white" />);
    expect(b.container.querySelector("img").getAttribute("src")).not.toBe(a.container.querySelector("img").getAttribute("src"));
  });
});

describe("logo da Ingressa em fundo escuro", () => {
  it("o nome usa a variável --ingressa-ink, para o tema escuro poder pôr branco", () => {
    const { container } = render(<IngressaLogo />);
    expect(container.innerHTML).toMatch(/var\(--ingressa-ink, #0F1B3D\)/i);
  });
});
