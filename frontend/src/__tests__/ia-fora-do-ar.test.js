import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// A faixa vermelha "IA fora do ar": só para a administração e a coordenação, alimentada por GET /ai-outage e pelo aviso ao vivo "aiOutage".
vi.mock("../services/api", () => ({ default: { get: vi.fn() } }));
const handlers = {};
vi.mock("../services/socket-io", () => ({ default: () => ({ on: (ev, fn) => { handlers[ev] = fn; }, off: vi.fn(), disconnect: vi.fn() }) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import AiOutageBanner from "../components/AiOutageBanner";

const mount = (user) => render(
  <MemoryRouter>
    <AuthContext.Provider value={{ user }}>
      <AiOutageBanner />
    </AuthContext.Provider>
  </MemoryRouter>
);
const ADMIN = { id: 1, profile: "admin", role: "admin" };
const DOWN = { active: true, since: "2026-12-08T10:00:00.000Z", reason: "o limite ou o saldo do provedor acabou", code: "no_balance", provider: "openai" };

beforeEach(() => { api.get.mockReset(); Object.keys(handlers).forEach((k) => delete handlers[k]); });
afterEach(() => cleanup());

describe("faixa da IA fora do ar", () => {
  it("mostra o motivo e que as conversas vão para a equipe", async () => {
    api.get.mockResolvedValue({ data: DOWN });
    mount(ADMIN);
    await waitFor(() => expect(screen.getByText(/A IA não está respondendo: o limite ou o saldo do provedor acabou\./)).toBeTruthy());
    expect(screen.getByText(/As conversas estão indo para a equipe\./)).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith("/ai-outage");
  });

  it("com a IA funcionando, nada aparece; o aviso ao vivo liga e desliga a faixa", async () => {
    api.get.mockResolvedValue({ data: { active: false } });
    const { container } = mount({ id: 2, profile: "user", role: "coordenacao" });
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container.textContent).toBe("");
    act(() => handlers.aiOutage(DOWN));
    expect(screen.getByText(/A IA não está respondendo/)).toBeTruthy();
    act(() => handlers.aiOutage({ active: false }));
    expect(container.textContent).toBe("");
  });

  it("consultor e tutor não veem a faixa nem pedem o estado", async () => {
    api.get.mockResolvedValue({ data: DOWN });
    for (const role of ["consultor", "tutor"]) {
      const { container, unmount } = mount({ id: 5, profile: "user", role });
      await new Promise((r) => setTimeout(r, 10));
      expect(container.textContent).toBe("");
      unmount();
    }
    expect(api.get).not.toHaveBeenCalled();
  });

  it("erro ao ler o estado: nada aparece (sem quebrar a tela)", async () => {
    api.get.mockRejectedValue(new Error("falhou"));
    const { container } = mount(ADMIN);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
