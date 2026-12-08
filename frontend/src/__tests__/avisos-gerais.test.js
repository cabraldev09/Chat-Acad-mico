import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@material-ui/core/styles";

// Agentes de IA > Avisos gerais: carregando, vazio, erro, criar e encerrar antes do prazo; e a faixa da Caixa (dados fictícios).
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
const answers = [];
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(answers.length ? answers.shift() : true)), default: () => null }));

import api from "../services/api";
import createAppTheme from "../theme";
import NoticesDialog from "../pages/AiAgents/NoticesDialog";
import AgentNoticesBar from "../components/AgentNoticesBar";

const later = (h) => new Date(Date.now() + h * 3600000).toISOString();
const POLOS = [{ id: 3, name: "Polo Centro" }, { id: 4, name: "Polo Norte" }];
const NOTICES = [
  { id: 1, text: "Sistema de provas fora do ar até as 18h.", poloIds: [3], startsAt: later(-1), endsAt: later(5), status: "ativo", canEnd: true },
  { id: 2, text: "Matrículas com desconto encerradas.", poloIds: null, startsAt: later(-30), endsAt: later(-2), status: "encerrado", canEnd: true },
];
const mount = () => render(<ThemeProvider theme={createAppTheme("light")}><NoticesDialog open onClose={() => undefined} /></ThemeProvider>);

beforeEach(() => { answers.length = 0; api.get.mockReset(); api.post.mockReset(); api.put.mockReset(); });
afterEach(() => cleanup());

describe("tela de avisos gerais", () => {
  it("mostra carregando e depois os avisos valendo e os encerrados", async () => {
    let done;
    api.get.mockReturnValue(new Promise((r) => { done = r; }));
    mount();
    expect(screen.getByLabelText("Carregando avisos")).toBeTruthy();
    done({ data: { notices: NOTICES, polos: POLOS, allPolos: true } });
    await waitFor(() => expect(screen.getByText("Sistema de provas fora do ar até as 18h.")).toBeTruthy());
    expect(screen.getByText("Valendo agora")).toBeTruthy();
    expect(screen.getByText("Encerrados")).toBeTruthy();
    expect(screen.getByText(/Polo Centro/)).toBeTruthy();
    expect(screen.getByText(/Todos os polos ·/)).toBeTruthy();
    // only the active one can be ended
    expect(screen.getAllByRole("button", { name: "Encerrar agora" })).toHaveLength(1);
  });

  it("sem avisos: diz que não há nenhum", async () => {
    api.get.mockResolvedValue({ data: { notices: [], polos: POLOS, allPolos: true } });
    mount();
    await waitFor(() => expect(screen.getByText("Nenhum aviso ainda.")).toBeTruthy());
  });

  it("erro ao carregar: avisa e deixa tentar de novo", async () => {
    api.get.mockRejectedValueOnce(new Error("falhou")).mockResolvedValue({ data: { notices: [], polos: POLOS, allPolos: true } });
    mount();
    await waitFor(() => expect(screen.getByText("Não foi possível carregar os avisos.")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByText("Nenhum aviso ainda.")).toBeTruthy());
  });

  it("cria o aviso para todos os polos com o prazo escolhido (até 72 horas)", async () => {
    api.get.mockResolvedValue({ data: { notices: [], polos: POLOS, allPolos: true } });
    api.post.mockResolvedValue({ data: { id: 9 } });
    mount();
    await waitFor(() => expect(screen.getByText("Nenhum aviso ainda.")).toBeTruthy());
    const publish = screen.getByRole("button", { name: "Publicar aviso" });
    expect(publish.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Aviso para os agentes/), { target: { value: "Plataforma em manutenção hoje à noite." } });
    fireEvent.click(publish);
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [url, body] = api.post.mock.calls[0];
    expect(url).toBe("/agent-notices");
    expect(body.text).toBe("Plataforma em manutenção hoje à noite.");
    expect(body.poloIds).toEqual([]);
    const hours = (new Date(body.endsAt).getTime() - new Date(body.startsAt).getTime()) / 3600000;
    expect(hours).toBeGreaterThan(0);
    expect(hours).toBeLessThanOrEqual(72);
  });

  it("coordenação escolhe só entre os seus polos e precisa marcar ao menos um", async () => {
    api.get.mockResolvedValue({ data: { notices: [], polos: [POLOS[0]], allPolos: false } });
    api.post.mockResolvedValue({ data: { id: 9 } });
    mount();
    await waitFor(() => expect(screen.getByText("Nenhum aviso ainda.")).toBeTruthy());
    expect(screen.queryByLabelText("Todos os polos")).toBeNull();
    fireEvent.change(screen.getByLabelText(/Aviso para os agentes/), { target: { value: "Aviso do polo." } });
    expect(screen.getByRole("button", { name: "Publicar aviso" }).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Polo Centro"));
    fireEvent.click(screen.getByRole("button", { name: "Publicar aviso" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1].poloIds).toEqual([3]);
  });

  it("encerra antes do prazo depois de confirmar", async () => {
    api.get.mockResolvedValue({ data: { notices: NOTICES, polos: POLOS, allPolos: true } });
    api.put.mockResolvedValue({ data: {} });
    mount();
    await waitFor(() => expect(screen.getByText("Sistema de provas fora do ar até as 18h.")).toBeTruthy());
    answers.push(false);
    fireEvent.click(screen.getByRole("button", { name: "Encerrar agora" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(api.put).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Encerrar agora" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/agent-notices/1/end"));
  });
});

describe("faixa de avisos na Caixa", () => {
  it("mostra os avisos valendo para os polos da pessoa", async () => {
    api.get.mockResolvedValue({ data: [{ id: 1, text: "Sistema de provas fora do ar até as 18h.", endsAt: later(5) }] });
    render(<AgentNoticesBar />);
    await waitFor(() => expect(screen.getByText("Sistema de provas fora do ar até as 18h.")).toBeTruthy());
    expect(api.get).toHaveBeenCalledWith("/agent-notices/active");
  });
  it("sem avisos ou com erro: nada aparece", async () => {
    api.get.mockResolvedValueOnce({ data: [] });
    const a = render(<AgentNoticesBar />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(a.container.textContent).toBe("");
    a.unmount();
    api.get.mockRejectedValueOnce(new Error("falhou"));
    const b = render(<AgentNoticesBar />);
    await new Promise((r) => setTimeout(r, 10));
    expect(b.container.textContent).toBe("");
  });
});
