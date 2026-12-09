import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter, Route } from "react-router-dom";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import VcardPreview, { parseVcard } from "../components/VcardPreview";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const card = (tel) => `BEGIN:VCARD\nVERSION:3.0\nN:;Maria Souza;;;\nFN:Maria Souza\n${tel}\nEND:VCARD`;
const mount = (body, props = {}) => render(
  <MemoryRouter><AuthContext.Provider value={{ user: { id: 1 } }}><VcardPreview vcard={body} {...props} /></AuthContext.Provider></MemoryRouter>
);
const noContacts = () => api.get.mockResolvedValue({ data: { contacts: [] } });

describe("contato compartilhado", () => {
  it("lê o nome e o número no próprio cartão, com ou sem +, e o waid tem prioridade", () => {
    expect(parseVcard(card("TEL;TYPE=CELL:11999999999"))).toEqual({ name: "Maria Souza", number: "5511999999999" });
    expect(parseVcard(card("TEL;type=CELL;waid=5569993667971:+55 69 99366-7971"))).toEqual({ name: "Maria Souza", number: "5569993667971" });
    expect(parseVcard(card("TEL:+55 (11) 98888-7777"))).toEqual({ name: "Maria Souza", number: "5511988887777" });
    expect(parseVcard("BEGIN:VCARD\nFN:Sem Telefone\nEND:VCARD")).toEqual({ name: "Sem Telefone", number: "" });
  });

  it("lê o cartão do WhatsApp do iPhone, com o telefone num grupo (item1.TEL)", () => {
    const ios = "BEGIN:VCARD\nVERSION:3.0\nN:Silva;Elisângela de Jesus;;;\nFN:Elisângela de Jesus Si lva\nitem1.TEL;waid=556996025017:+55 69 9602-5017\nitem1.X-ABLabel:Celular\nEND:VCARD";
    expect(parseVcard(ios)).toEqual({ name: "Elisângela de Jesus Si lva", number: "556996025017" });
    expect(parseVcard("BEGIN:VCARD\nFN:Ana\nitem2.TEL:+55 11 98888-7777\nEND:VCARD")).toEqual({ name: "Ana", number: "5511988887777" });
  });

  it("mostrar o cartão não cria contato; só ao clicar em Conversar", async () => {
    noContacts();
    api.post.mockImplementation((url) => Promise.resolve({ data: url === "/contact" ? { id: 42, name: "Maria Souza", number: "5511999999999" } : { id: 9 } }));
    mount(card("TEL;TYPE=CELL:11999999999"));
    expect(screen.getByText("Maria Souza")).toBeTruthy();
    // as on WhatsApp, only the name shows; the number is in the hint of the card
    expect(screen.getByTitle("Conversar com Maria Souza (+55 11 99999-9999)")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 700));
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Conversar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/contact", { name: "Maria Souza", number: "5511999999999", email: "" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/tickets", { contactId: 42, userId: 1, status: "open" }));
  });

  it("Conversar abre pelo mesmo número em que o cartão chegou, e vai para a conversa que já existe", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/tickets/7" ? { id: 7, whatsappId: 3 } : { contacts: [] } }));
    api.post.mockImplementation((url) => (url === "/contact"
      ? Promise.resolve({ data: { id: 42 } })
      : Promise.reject({ response: { data: { error: "ERR_OTHER_OPEN_TICKET", data: { ticketId: 381 } } } })));
    let path = "";
    render(
      <MemoryRouter><AuthContext.Provider value={{ user: { id: 1 } }}>
        <VcardPreview vcard={card("item1.TEL;waid=556996025017:+55 69 9602-5017")} ticketId={7} />
        <Route path="*" render={({ location }) => { path = location.pathname; return null; }} />
      </AuthContext.Provider></MemoryRouter>
    );
    fireEvent.click(screen.getByText("Conversar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/tickets", { contactId: 42, userId: 1, status: "open", whatsappId: 3 }));
    await waitFor(() => expect(path).toBe("/tickets/381"));
  });

  it("mostra a foto de quem já é contato; sem ela, a silhueta", async () => {
    api.get.mockResolvedValue({ data: { contacts: [{ id: 5, number: "5511999999999", profilePicUrl: "https://foto.test/maria.jpg" }] } });
    const { container } = mount(card("TEL;TYPE=CELL:11999999999"));
    await waitFor(() => expect(container.querySelector("img[src='https://foto.test/maria.jpg']")).toBeTruthy());
  });

  it("sem número, o botão fica desabilitado e diz por quê", () => {
    mount("BEGIN:VCARD\nFN:Sem Telefone\nEND:VCARD");
    expect(screen.getByText("Sem Telefone")).toBeTruthy();
    expect(screen.getByText("Contato sem telefone no cartão")).toBeTruthy();
    expect(screen.getByText("Conversar").closest("button").disabled).toBe(true);
  });
});

import { parseVcards } from "../components/VcardPreview";

describe("vários contatos numa mensagem", () => {
  it("lê todos os cartões e mostra cada um com o botão Conversar", () => {
    noContacts();
    const body = `${card("TEL;waid=5569911110001:+55 69 91111-0001")}\n${card("TEL:+55 69 92222-0002").replace(/Maria Souza/g, "João Lima")}`;
    expect(parseVcards(body)).toEqual([{ name: "Maria Souza", number: "5569911110001" }, { name: "João Lima", number: "5569922220002" }]);
    mount(body);
    expect(screen.getByText("Maria Souza")).toBeTruthy();
    expect(screen.getByText("João Lima")).toBeTruthy();
    expect(screen.getAllByText("Conversar")).toHaveLength(2);
  });
});
