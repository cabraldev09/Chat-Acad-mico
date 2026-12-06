import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent, waitFor, within } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import InviteStaffDialog from "../components/InviteStaffDialog";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const pick = async (label, option) => {
  fireEvent.mouseDown(within(screen.getByTestId(`campo-${label}`)).getByRole("button"));
  fireEvent.click(await screen.findByRole("option", { name: option }));
};

// The invite from the screen Usuários (PM-01): the administrator and the coordination, each with what it may do
describe("convite de funcionário pela tela Usuários", () => {
  it("coordenação: só os perfis e os polos dela, polo obrigatório, o link vai só por e-mail", async () => {
    api.post.mockResolvedValue({ data: { userId: 7, name: "Ana Lima", email: "ana@x.com", mailed: true } });
    render(<InviteStaffDialog open onClose={vi.fn()} options={{ roles: ["consultor", "tutor"], polos: [{ id: 3, name: "Centro" }], mailReady: true }} />);
    fireEvent.mouseDown(within(screen.getByTestId("campo-Perfil")).getByRole("button"));
    const roles = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(roles).toEqual(["Consultor", "Tutor"]);
    fireEvent.click(screen.getByRole("option", { name: "Consultor" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana Lima" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@x.com" } });
    // no polo yet: the coordination cannot send
    expect(screen.getByText("Convidar").closest("button").disabled).toBe(true);
    await pick("Polo", "Centro");
    fireEvent.click(screen.getByText("Convidar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/invites", { name: "Ana Lima", email: "ana@x.com", role: "consultor", poloId: 3 }));
    await screen.findByText(/Convite enviado por e-mail para ana@x.com/);
    expect(screen.queryByText(/redefinir-senha/)).toBeNull();
  });

  it("coordenação sem o e-mail do sistema: explica e não deixa convidar", () => {
    render(<InviteStaffDialog open onClose={vi.fn()} options={{ roles: ["consultor"], polos: [{ id: 3, name: "Centro" }], mailReady: false }} />);
    expect(screen.getByText(/peça ao administrador/)).toBeTruthy();
    expect(screen.getByText("Convidar").closest("button").disabled).toBe(true);
  });

  it("administrador: qualquer perfil, polo opcional, e o link para copiar", async () => {
    api.post.mockResolvedValue({ data: { userId: 8, name: "Rui Dias", email: "rui@x.com", mailed: false, link: "http://front/redefinir-senha/abc" } });
    render(<InviteStaffDialog open onClose={vi.fn()} options={{ roles: ["admin", "coordenacao", "consultor"], polos: [{ id: 3, name: "Centro" }], mailReady: false }} />);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Rui Dias" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "rui@x.com" } });
    fireEvent.click(screen.getByText("Convidar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/invites", { name: "Rui Dias", email: "rui@x.com", role: "consultor", poloId: null }));
    await screen.findByText("http://front/redefinir-senha/abc");
    expect(screen.getByText(/envie o link você mesmo/)).toBeTruthy();
  });

  it("reenvio: mostra o link novo ao administrador", async () => {
    render(<InviteStaffDialog open onClose={vi.fn()} result={{ name: "Rui Dias", email: "rui@x.com", mailed: false, link: "http://front/redefinir-senha/def" }} />);
    expect(screen.getByText("http://front/redefinir-senha/def")).toBeTruthy();
  });
});
