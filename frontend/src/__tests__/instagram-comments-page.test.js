import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import toastError from "../errors/toastError";
import { AuthContext } from "../context/Auth/AuthContext";
import InstagramComments, { privateHint } from "../pages/InstagramComments";

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const wrap = (user = { id: 5, profile: "user", role: "consultor", queues: [] }) =>
  render(<ThemeProvider theme={theme}><AuthContext.Provider value={{ user }}><MemoryRouter><InstagramComments /></MemoryRouter></AuthContext.Provider></ThemeProvider>);

// example data only (fictitious)
const later = new Date(Date.now() + 5 * 86400000).toISOString();
const COMMENTS = {
  comments: [
    { id: 1, commentId: "c1", mediaId: "m1", username: "pessoa.exemplo", text: "Quero saber da bolsa", createdAt: "2026-12-05T10:00:00Z", hidden: false, publicReply: null, privateState: "available", privateUntil: later },
    { id: 2, commentId: "c2", mediaId: "m1", username: "outra.pessoa", text: "Oi", createdAt: "2026-11-20T10:00:00Z", hidden: true, hiddenReason: "telefone", publicReply: "Te chamei no direct", privateState: "sent", privateUntil: later },
  ],
  posts: [{ id: "m1", caption: "Vestibular aberto", image: null, permalink: null }],
  postsError: false,
};

describe("comentários do Instagram na caixa de atendimento", () => {
  it("lista os comentários; a mensagem privada só fica disponível uma vez", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/instagram/comment-connections") return Promise.resolve({ data: [{ id: 4, name: "Instagram do polo" }] });
      if (url === "/channels/4/instagram/comments") return Promise.resolve({ data: COMMENTS });
      return Promise.reject(new Error(url));
    });
    api.post.mockResolvedValue({ data: {} });
    wrap();
    await waitFor(() => expect(screen.getByText("Quero saber da bolsa")).toBeTruthy());
    expect(screen.getByText("Oculto: telefone")).toBeTruthy();
    expect(screen.getByText("Resposta no post: Te chamei no direct")).toBeTruthy();
    expect(screen.getAllByText("No post: Vestibular aberto")).toHaveLength(2);
    const privates = screen.getAllByText("Mensagem privada").map((b) => b.closest("button"));
    expect(privates[0].disabled).toBe(false);
    expect(privates[1].disabled).toBe(true);
    // a consultant does not hide or show comments
    expect(screen.queryByText("Ocultar")).toBeNull();
    fireEvent.click(privates[0]);
    fireEvent.change(document.getElementById("ig-reply-text"), { target: { value: "Oi! Te chamei aqui." } });
    fireEvent.click(screen.getByText("Enviar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/channels/4/instagram/comments/c1/reply", { mode: "private", text: "Oi! Te chamei aqui." }));
  });

  it("sem conta do Instagram: diz o que fazer", async () => {
    api.get.mockResolvedValue({ data: [] });
    wrap();
    await waitFor(() => expect(screen.getByText("Nenhuma conta do Instagram para você")).toBeTruthy());
  });

  it("erro ao carregar e lista vazia", async () => {
    api.get.mockImplementation((url) => (url === "/instagram/comment-connections" ? Promise.resolve({ data: [{ id: 4, name: "IG" }] }) : Promise.reject(new Error("x"))));
    wrap();
    await waitFor(() => expect(screen.getByText("Não foi possível carregar os comentários.")).toBeTruthy());
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/instagram/comment-connections" ? [{ id: 4, name: "IG" }] : { comments: [], posts: [], postsError: false } }));
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText("Nenhum comentário ainda")).toBeTruthy());
  });

  it("gestão pode mostrar de novo um comentário ocultado; recusa da Meta aparece", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/instagram/comment-connections" ? [{ id: 4, name: "IG" }] : COMMENTS }));
    api.post.mockRejectedValue({ response: { data: { error: "ERR_IG_REPLY_FAILED" } } });
    wrap({ id: 1, profile: "admin", role: "admin", queues: [] });
    await waitFor(() => expect(screen.getByText("Mostrar de novo")).toBeTruthy());
    fireEvent.click(screen.getByText("Mostrar de novo"));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(api.post.mock.calls[0]).toEqual(["/channels/4/instagram/comments/c2/visibility", { hidden: false }]);
  });

  it("explica a regra da mensagem privada", () => {
    expect(privateHint({ privateState: "expired" })).toMatch(/7 dias/);
    expect(privateHint({ privateState: "sent" })).toMatch(/uma por comentário/);
  });
});
