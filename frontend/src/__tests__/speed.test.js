import React from "react";
import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));

import api from "../services/api";
import useTickets from "../hooks/useTickets";
import { fetchAllUsers, clearUsersCache } from "../utils/fetchAllUsers";

beforeEach(() => { api.get.mockReset(); clearUsersCache(); });
afterEach(() => { cleanup(); });

const Probe = ({ onState, ...props }) => { onState(useTickets({ pageNumber: 1, status: "open", ...props })); return null; };
const page = (tickets) => ({ data: { tickets, hasMore: false, count: tickets.length } });

describe("lista de conversas sem espera", () => {
  it("a primeira carga e a troca de aba buscam na hora", async () => {
    api.get.mockResolvedValue(page([{ id: 1 }]));
    let state;
    const { rerender } = render(<Probe onState={(s) => { state = s; }} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1), { timeout: 150 });
    await waitFor(() => expect(state.tickets).toEqual([{ id: 1 }]), { timeout: 150 });
    rerender(<Probe status="pending" onState={(s) => { state = s; }} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2), { timeout: 150 });
  });

  it("o texto da busca ainda espera a pessoa parar de digitar", async () => {
    api.get.mockResolvedValue(page([]));
    const { rerender } = render(<Probe onState={() => {}} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1), { timeout: 150 });
    rerender(<Probe searchParam="ma" onState={() => {}} />);
    rerender(<Probe searchParam="mar" onState={() => {}} />);
    await new Promise((r) => setTimeout(r, 150));
    expect(api.get).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2), { timeout: 1000 });
    expect(api.get.mock.calls[1][1].params.searchParam).toBe("mar");
  });

  it("uma resposta antiga que chega depois não troca a lista da aba atual", async () => {
    let slow;
    api.get
      .mockImplementationOnce(() => new Promise((r) => { slow = r; }))
      .mockResolvedValueOnce(page([{ id: 2 }]));
    let state;
    const { rerender } = render(<Probe onState={(s) => { state = s; }} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1), { timeout: 150 });
    rerender(<Probe status="pending" onState={(s) => { state = s; }} />);
    await waitFor(() => expect(state.tickets).toEqual([{ id: 2 }]), { timeout: 300 });
    slow(page([{ id: 1 }]));
    await new Promise((r) => setTimeout(r, 20));
    expect(state.tickets).toEqual([{ id: 2 }]);
  });
});

describe("lista de usuários reaproveitada", () => {
  it("duas telas pedindo ao mesmo tempo fazem uma busca só; depois de limpar, busca de novo", async () => {
    api.get.mockResolvedValue({ data: { users: [{ id: 1 }], hasMore: false } });
    const [a, b] = await Promise.all([fetchAllUsers(), fetchAllUsers()]);
    expect(a).toEqual([{ id: 1 }]);
    expect(b).toEqual([{ id: 1 }]);
    await fetchAllUsers();
    expect(api.get).toHaveBeenCalledTimes(1);
    clearUsersCache();
    await fetchAllUsers();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("uma falha não fica guardada", async () => {
    api.get.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce({ data: { users: [{ id: 3 }], hasMore: false } });
    await expect(fetchAllUsers()).rejects.toThrow("rede");
    await expect(fetchAllUsers()).resolves.toEqual([{ id: 3 }]);
  });
});
