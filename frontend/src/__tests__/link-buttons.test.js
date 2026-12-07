import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import toastError from "../errors/toastError";
import { LinkButtonsDialog, linkButtonsProblem } from "../components/LinkButtonsEditor";

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const theme = createTheme({});
const wrap = (node) => render(<ThemeProvider theme={theme}>{node}</ThemeProvider>);

describe("botões de link: regras na tela", () => {
  it("diz o que falta, em português", () => {
    expect(linkButtonsProblem("", [{ label: "A", url: "https://a.com" }])).toMatch(/texto/);
    expect(linkButtonsProblem("Oi", [])).toMatch(/pelo menos um botão/);
    expect(linkButtonsProblem("Oi", [{ label: "A", url: "a.com" }])).toMatch(/http/);
    expect(linkButtonsProblem("Oi", [{ label: "Um nome comprido demais", url: "https://a.com" }])).toMatch(/20 letras/);
    expect(linkButtonsProblem("Oi", [1, 2, 3, 4].map((i) => ({ label: `B${i}`, url: "https://a.com" })))).toMatch(/3 botões/);
    expect(linkButtonsProblem("Oi", [{ label: "A", url: "https://a.com/{{var:x}}" }], { allowVars: true })).toBeNull();
    expect(linkButtonsProblem("Oi", [{ label: "A", url: "https://a.com" }, { label: "", url: "" }])).toBeNull();
  });
});

describe("enviar botões de link pela conversa", () => {
  it("no Instagram explica o cartão; envia só quando está completo", async () => {
    api.post.mockResolvedValue({ data: { id: "m1" } });
    const onClose = vi.fn();
    wrap(<LinkButtonsDialog open ticketId={12} channel="instagram" onClose={onClose} />);
    expect(screen.getByText(/cartão com os botões/)).toBeTruthy();
    const send = screen.getByText("Enviar").closest("button");
    expect(send.disabled).toBe(true);
    fireEvent.change(document.getElementById("lb-text"), { target: { value: "Veja as bolsas" } });
    fireEvent.change(document.getElementById("lb-label-0"), { target: { value: "Bolsas" } });
    fireEvent.change(document.getElementById("lb-url-0"), { target: { value: "https://exemplo.com/bolsas" } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.post.mock.calls[0][0]).toBe("/messages/12/links");
    expect(api.post.mock.calls[0][1]).toMatchObject({ body: "Veja as bolsas", buttons: [{ label: "Bolsas", url: "https://exemplo.com/bolsas" }] });
  });

  it("no WhatsApp avisa que os links vão no texto; erro do servidor aparece e a janela fica aberta", async () => {
    api.post.mockRejectedValue({ response: { data: { error: "ERR_REPLY_WINDOW_CLOSED" } } });
    const onClose = vi.fn();
    wrap(<LinkButtonsDialog open ticketId={3} channel="whatsapp" onClose={onClose} />);
    expect(screen.getByText(/links vão escritos embaixo do texto/)).toBeTruthy();
    fireEvent.change(document.getElementById("lb-text"), { target: { value: "Oi" } });
    fireEvent.change(document.getElementById("lb-label-0"), { target: { value: "Site" } });
    fireEvent.change(document.getElementById("lb-url-0"), { target: { value: "https://exemplo.com" } });
    fireEvent.click(screen.getByText("Enviar").closest("button"));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
  });
});
