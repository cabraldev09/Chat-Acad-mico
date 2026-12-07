import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";

vi.mock("../config", () => ({ getBackendUrl: () => "http://api.test/" }));

import { CompanyContext } from "../context/Company/CompanyContext";
import { PortalLogo } from "../components/BrandLogo";

// O logo da universidade no portal do aluno e no do afiliado (dados fictícios)
afterEach(() => cleanup());
const withCompany = (ui) => render(<CompanyContext.Provider value={{ company: { configured: true, name: "Rede Teste", logo: "" }, loaded: true, reload: vi.fn() }}>{ui}</CompanyContext.Provider>);

describe("logo da universidade nos portais", () => {
  it("pessoa de outra universidade com logo: a imagem dela, com o nome no texto alternativo", () => {
    const { container } = withCompany(<PortalLogo brand={{ name: "Universidade Dois", logo: "data:image/png;base64,AAAA" }} height={40} />);
    const img = container.querySelector("img");
    expect(img.getAttribute("src")).toBe("data:image/png;base64,AAAA");
    expect(img.getAttribute("alt")).toBe("Universidade Dois");
    expect(img.style.height).toBe("40px");
  });

  it("sem universidade própria (ou sem logo): a marca da empresa, como antes", () => {
    const { container } = withCompany(<PortalLogo brand={null} />);
    expect(screen.getByText("Rede Teste")).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    cleanup();
    withCompany(<PortalLogo brand={{ name: "Sem logo", logo: "" }} />);
    expect(screen.getByText("Rede Teste")).toBeTruthy();
  });
});
