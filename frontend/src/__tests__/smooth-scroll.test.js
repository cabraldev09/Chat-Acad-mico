import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { easeInOutCubic, glideTo } from "../pages/Site/smoothScroll";

describe("rolagem suave do site", () => {
  it("curva começa e termina parada e passa pela metade no meio", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75);
  });

  describe("clique em link de seção", () => {
    beforeEach(() => {
      document.body.innerHTML = '<section id="recursos"><h2>Recursos</h2></section><a id="l" href="/site#recursos">Recursos</a><a id="x" href="/site#nada">Nada</a><a id="o" href="/login">Entrar</a>';
      window.scrollTo = vi.fn();
      window.matchMedia = () => ({ matches: true });
      window.history.pushState(null, "", "/site");
    });
    afterEach(() => { document.body.innerHTML = ""; });
    const click = (id, extra = {}) => { const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...extra }); document.getElementById(id).dispatchEvent(e); return glideTo(e) && e; };

    it("vai para a seção, atualiza o endereço e leva o foco para ela", () => {
      const e = click("l");
      expect(e).toBeTruthy();
      expect(window.location.hash).toBe("#recursos");
      expect(document.activeElement.id).toBe("recursos");
      expect(window.scrollTo).toHaveBeenCalled();
    });
    it("não mexe em link para outra página, em seção que não existe, nem em clique com Ctrl", () => {
      expect(click("o")).toBe(false);
      expect(click("x")).toBe(false);
      expect(click("l", { ctrlKey: true })).toBe(false);
    });
  });
});
