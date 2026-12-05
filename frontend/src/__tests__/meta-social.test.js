import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, afterEach } from "vitest";

afterEach(cleanup);
import MetaLogo from "../components/MetaLogo";
import { WhatsApp3D, Instagram3D, Facebook3D } from "../icons/channels3d";
import { SocialLinks, socialLinks, socialValues } from "../pages/Site/social";
import { CompanyContext } from "../context/Company/CompanyContext";
import Security from "../pages/Site/sections/Security";
import Hero from "../pages/Site/sections/Hero";

describe("logo da Meta", () => {
  it("mostra a imagem com texto alternativo Meta", () => {
    render(<MetaLogo height={20} />);
    const img = screen.getByAltText("Meta");
    expect(img.getAttribute("style")).toContain("height: 20px");
  });
  it("aparece no selo do topo e em Segurança", () => {
    const { unmount } = render(<MemoryRouter><Hero /></MemoryRouter>);
    expect(screen.getAllByAltText("Meta").length).toBe(1);
    unmount();
    render(<MemoryRouter><Security /></MemoryRouter>);
    expect(screen.getAllByAltText("Meta").length).toBe(1);
  });
});

describe("ícones 3D dos canais", () => {
  it("renderizam com nome e tamanho", () => {
    for (const [I, name] of [[WhatsApp3D, "WhatsApp"], [Instagram3D, "Instagram"], [Facebook3D, "Facebook"]]) {
      const { unmount } = render(<I size={40} />);
      const svg = screen.getByAltText(name);
      expect(svg.getAttribute("width")).toBe("40");
      unmount();
    }
  });
});

describe("redes sociais da Ingressa", () => {
  it("sem endereço nenhum, nada aparece", () => {
    const { container } = render(<SocialLinks values={{}} />);
    expect(container.firstChild).toBeNull();
  });
  it("só entram endereços https", () => {
    expect(socialLinks({ instagram: "http://x.com/a", facebook: "javascript:alert(1)", linkedin: "https://linkedin.com/company/x" }).map((n) => n.key)).toEqual(["linkedin"]);
  });
  it("com endereço, abre em nova aba com rel seguro", () => {
    render(<SocialLinks values={{ instagram: "https://instagram.com/ingressa", facebook: "https://facebook.com/ingressa", linkedin: "https://linkedin.com/company/ingressa" }} />);
    for (const n of ["Instagram", "Facebook", "LinkedIn"]) {
      const a = screen.getByLabelText(`${n} da Ingressa`);
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });
});

describe("redes sociais preenchidas na área do administrador", () => {
  const withCompany = (company) => render(<CompanyContext.Provider value={{ company, loaded: true, reload: () => Promise.resolve() }}><SocialLinks /></CompanyContext.Provider>);
  it("lê os endereços da empresa e mostra só os que existem", () => {
    withCompany({ socialInstagram: "https://www.instagram.com/ingressa", socialFacebook: "", socialLinkedin: "" });
    expect(screen.getByLabelText("Instagram da Ingressa").getAttribute("href")).toBe("https://www.instagram.com/ingressa");
    expect(screen.queryByLabelText("Facebook da Ingressa")).toBeNull();
    expect(screen.queryByLabelText("LinkedIn da Ingressa")).toBeNull();
  });
  it("sem nada preenchido, a linha some", () => {
    const { container } = withCompany({});
    expect(container.querySelector(".st-social")).toBeNull();
    expect(socialValues(null)).toEqual({ instagram: "", facebook: "", linkedin: "" });
  });
});
