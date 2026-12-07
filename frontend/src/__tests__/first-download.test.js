import React from "react";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: {} })), put: vi.fn(), post: vi.fn() } }));
const modalRenders = vi.fn();
vi.mock("../components/UserModal", () => ({
  default: ({ open, userId }) => {
    modalRenders(open, userId);
    return open ? <div role="dialog">perfil {userId}</div> : null;
  },
}));

import { ThemeProvider } from "@material-ui/core/styles";
import createAppTheme from "../theme";
import dropThinWeight from "../icons/dropThinWeight";
import { AuthContext } from "../context/Auth/AuthContext";
import SidebarUserMenu from "../components/SidebarUserMenu";
import { Bell, Pause } from "../icons/phosphor-shim";

afterEach(() => { cleanup(); modalRenders.mockClear(); });

const DEFS = join(dirname(fileURLToPath(import.meta.url)), "../../node_modules/@phosphor-icons/react/dist/defs");
const weightsOf = (code) => [...code.matchAll(/^\s*"(bold|duotone|fill|light|regular|thin)",$/gm)].map((m) => m[1]);

describe("ícones sem o traço fino no pacote", () => {
  it("cada ícone perde só o \"thin\" e mantém os outros 5 pesos, inteiros", () => {
    const files = readdirSync(DEFS).filter((f) => f.endsWith(".mjs"));
    expect(files.length).toBeGreaterThan(1000);
    let before = 0;
    let after = 0;
    files.forEach((f) => {
      const code = readFileSync(join(DEFS, f), "utf8");
      const out = dropThinWeight(code);
      before += code.length;
      after += out.length;
      expect(weightsOf(code)).toEqual(["bold", "duotone", "fill", "light", "regular", "thin"]);
      expect(weightsOf(out)).toEqual(["bold", "duotone", "fill", "light", "regular"]);
      expect(out).toMatch(/\]\);\s*export \{/);
    });
    expect(after).toBeLessThan(before * 0.9);
  });

  it("um arquivo de outro formato fica como está", () => {
    const other = "export const x = new Map([[\"regular\", 1]]);";
    expect(dropThinWeight(other)).toBe(other);
  });

  it("pedir \"thin\" desenha o \"light\" e o peso pedido pela tela continua valendo", () => {
    const { container } = render(<div><Bell weight="thin" /><Pause weight="fill" /><Bell strokeWidth={1.5} /></div>);
    const paths = [...container.querySelectorAll("svg")].map((svg) => svg.innerHTML);
    expect(paths[0]).toBe(paths[2]); // thin = light (strokeWidth 1.5)
    expect(paths[0].length).toBeGreaterThan(20);
    expect(paths[1].length).toBeGreaterThan(20);
  });
});

describe("formulário de perfil fora da primeira carga", () => {
  const user = { id: 7, name: "Pessoa Teste", profile: "consultor" };
  const menu = () => render(
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user, handleLogout: vi.fn() }}>
        <SidebarUserMenu collapsed={false} />
      </AuthContext.Provider>
    </ThemeProvider>
  );

  it("o menu aparece sem montar o formulário; ele abre ao escolher Perfil", async () => {
    menu();
    expect(screen.getByText("Pessoa Teste")).toBeTruthy();
    expect(modalRenders).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Conta e opções do usuário"));
    fireEvent.click(await screen.findByText("Perfil"));
    await waitFor(() => expect(screen.getByRole("dialog").textContent).toBe("perfil 7"));
    expect(modalRenders).toHaveBeenCalledWith(true, 7);
  });
});
