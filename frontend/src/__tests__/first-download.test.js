import React from "react";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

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
import LazyProfile from "../components/SidebarUserMenu/LazyProfile";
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

describe("formulário de perfil sob demanda: abrindo e falha sem tela branca", () => {
  const Fake = ({ open, userId }) => (open ? <div role="dialog" aria-label="perfil">perfil {userId}</div> : null);

  it("enquanto o arquivo chega, uma janela diz que o perfil está abrindo", async () => {
    let arrive;
    const load = () => new Promise((resolve) => { arrive = () => resolve({ default: Fake }); });
    render(<LazyProfile open onClose={vi.fn()} userId={7} load={load} />);
    expect((await screen.findByRole("status")).textContent).toBe("Abrindo o perfil...");
    await act(async () => { arrive(); });
    expect((await screen.findByLabelText("perfil")).textContent).toBe("perfil 7");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("se o arquivo não vem, avisa e oferece tentar de novo, sem recarregar a página; a nova tentativa abre o perfil", async () => {
    const reload = vi.fn();
    const original = window.location;
    delete window.location;
    window.location = { ...original, reload };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    let calls = 0;
    const load = () => { calls += 1; return calls === 1 ? Promise.reject(new Error("sem internet")) : Promise.resolve({ default: Fake }); };
    const onClose = vi.fn();
    render(<div><span>tela de trás</span><LazyProfile open onClose={onClose} userId={7} load={load} /></div>);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Não foi possível abrir o perfil/);
    expect(screen.getByText("tela de trás")).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Tentar de novo"));
    expect((await screen.findByLabelText("perfil")).textContent).toBe("perfil 7");
    expect(calls).toBe(2);
    expect(reload).not.toHaveBeenCalled();
    quiet.mockRestore();
    window.location = original;
  });

  it("fechar o aviso fecha mesmo (não reabre nem tenta de novo sozinho); abrir Perfil de novo tenta outra vez", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    let calls = 0;
    const load = () => { calls += 1; return calls === 1 ? Promise.reject(new Error("sem internet")) : Promise.resolve({ default: Fake }); };
    let open = true;
    const onClose = vi.fn(() => { open = false; });
    const { rerender } = render(<LazyProfile open={open} onClose={onClose} userId={7} load={load} />);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByText("Fechar"));
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<LazyProfile open={open} onClose={onClose} userId={7} load={load} />);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toBe(1);
    expect(screen.queryByLabelText("perfil")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    open = true;
    rerender(<LazyProfile open={open} onClose={onClose} userId={7} load={load} />);
    expect((await screen.findByLabelText("perfil")).textContent).toBe("perfil 7");
    expect(calls).toBe(2);
    quiet.mockRestore();
  });

});

describe("perfil sob demanda: segunda falha seguida oferece recarregar", () => {
  const Fake = ({ open, userId }) => (open ? <div role="dialog" aria-label="perfil">perfil {userId}</div> : null);
  it("na primeira falha só tenta de novo; na segunda, explica os dois casos e oferece recarregar (a pessoa escolhe)", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.fn();
    const original = window.location;
    delete window.location;
    window.location = { ...original, reload };
    let calls = 0;
    const load = () => { calls += 1; return calls <= 2 ? Promise.reject(new Error("arquivo antigo")) : Promise.resolve({ default: Fake }); };
    render(<LazyProfile open onClose={vi.fn()} userId={7} load={load} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Confira a internet/);
    expect(screen.queryByText("Recarregar a página")).toBeNull();
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/versão nova do sistema/));
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Recarregar a página"));
    expect(reload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Tentar de novo"));
    expect((await screen.findByLabelText("perfil")).textContent).toBe("perfil 7");
    window.location = original;
    quiet.mockRestore();
  });
});

describe("arquivo do perfil que falha no build publicado: a aba não recarrega", () => {
  const swapLocation = () => {
    const reload = vi.fn();
    const original = window.location;
    delete window.location;
    window.location = { ...original, reload };
    return { reload, restore: () => { window.location = original; } };
  };
  // what Vite does when the file of an import() does not come: it fires vite:preloadError and, if nobody stops it, the import fails
  const viteImport = (fail) => () => {
    const e = new Event("vite:preloadError", { cancelable: true });
    e.payload = new Error("Failed to fetch dynamically imported module");
    window.dispatchEvent(e);
    return e.defaultPrevented ? Promise.resolve(undefined) : fail ? Promise.reject(e.payload) : Promise.resolve({ default: () => null });
  };

  it("durante a carga do perfil o aviso do Vite não recarrega a aba e a falha chega ao aviso do perfil; fora dela, recarrega como antes", async () => {
    const { installChunkRecovery, withoutReload } = await import("../utils/lazyPage");
    installChunkRecovery();
    const loc = swapLocation();
    try { sessionStorage.clear(); } catch (e) { /* none */ }
    await expect(withoutReload(viteImport(true))).rejects.toThrow("Failed to fetch");
    expect(loc.reload).not.toHaveBeenCalled();
    // the same failure of another file (a page) still reloads once, as before
    await viteImport(true)();
    expect(loc.reload).toHaveBeenCalledTimes(1);
    loc.restore();
  });

  it("o carregador do perfil passa pela janela sem recarga e, com o arquivo falhando, mostra o aviso sem recarregar", async () => {
    const { loadProfile } = await import("../components/SidebarUserMenu/LazyProfile");
    expect(String(loadProfile)).toMatch(/withoutReload/);
    const { withoutReload } = await import("../utils/lazyPage");
    const loc = swapLocation();
    try { sessionStorage.clear(); } catch (e) { /* none */ }
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const load = () => withoutReload(viteImport(true));
    render(<LazyProfile open onClose={vi.fn()} userId={7} load={load} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Não foi possível abrir o perfil/);
    expect(loc.reload).not.toHaveBeenCalled();
    quiet.mockRestore();
    loc.restore();
  });
});
