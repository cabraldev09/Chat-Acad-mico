import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, afterEach } from "vitest";

afterEach(cleanup);
import MetaLogo from "../components/MetaLogo";
import { WhatsApp3D, Instagram3D, Messenger3D, Telegram3D, Facebook3D } from "../icons/channels3d";
import { SocialLinks, socialLinks } from "../pages/Site/social";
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
    for (const [I, name] of [[WhatsApp3D, "WhatsApp"], [Instagram3D, "Instagram"], [Messenger3D, "Messenger"], [Telegram3D, "Telegram"], [Facebook3D, "Facebook"]]) {
      const { unmount } = render(<I size={40} />);
      const svg = screen.getByRole("img", { name });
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
