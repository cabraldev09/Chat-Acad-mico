import React from "react";
import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { render, fireEvent, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("../pages/PoloPages/shared", async (orig) => ({ ...(await orig()), http: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../hooks/useUniversities", () => ({ useUniversities: () => [] }));

import { http } from "../pages/PoloPages/shared";
import api from "../services/api";
import Capture from "../pages/PoloPages/Capture";
import Links from "../pages/PoloPages/Links";
import PoloPages from "../pages/SettingsHub/PoloPages";

const match = { params: { slug: "polo-centro" } };
const notFound = () => Object.assign(new Error("404"), { response: { status: 404 } });
const capturePage = {
  title: "Graduação no Polo Centro", intro: "", polo: { name: "Polo Centro", city: "Porto Velho", state: "RO" }, institution: { name: "Uni", logo: null, site: null },
  color: "#123456", courses: [{ id: 11, name: "Pedagogia", modality: "EAD" }, { id: 12, name: "Enfermagem", modality: null }], fixedCourseId: null, consent: "Autorizo o contato, conforme a LGPD."
};

beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
  api.get.mockReset();
  window.history.pushState({}, "", "/p/polo-centro?utm_source=instagram&utm_campaign=bio&x=1");
});
afterEach(() => cleanup());

describe("página de captura do polo", () => {
  it("mostra carregando, depois o formulário, e envia com o UTM do endereço", async () => {
    http.get.mockResolvedValueOnce({ data: capturePage });
    http.post.mockResolvedValueOnce({ data: { message: "Um consultor do polo fala com você." } });
    render(<Capture match={match} />);
    expect(screen.getByRole("status").textContent).toContain("Carregando");
    await screen.findByText("Graduação no Polo Centro");
    const button = screen.getByText("Quero ser contatado", { selector: "form button" });
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Maria" } });
    fireEvent.change(screen.getByLabelText("WhatsApp com DDD"), { target: { value: "69999991234" } });
    expect(screen.getByLabelText("WhatsApp com DDD").value).toBe("(69) 99999-1234");
    fireEvent.change(screen.getByLabelText(/Curso de interesse/), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button);
    await screen.findByText("Um consultor do polo fala com você.");
    const [url, body] = http.post.mock.calls[0];
    expect(url).toBe("/public/polo-pages/polo-centro/captura");
    expect(body).toMatchObject({ name: "Maria", phone: "(69) 99999-1234", courseId: 12, consent: true, website: "", utm_source: "instagram", utm_campaign: "bio" });
    expect(body.x).toBeUndefined();
  });

  it("mostra o erro do servidor no formulário", async () => {
    http.get.mockResolvedValueOnce({ data: { ...capturePage, fixedCourseId: 11 } });
    http.post.mockRejectedValueOnce(Object.assign(new Error("429"), { response: { status: 429, data: { error: "Este WhatsApp já enviou o cadastro hoje." } } }));
    render(<Capture match={match} />);
    await screen.findByText("Curso desta página");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("Quero ser contatado", { selector: "form button" }));
    expect((await screen.findByRole("alert")).textContent).toContain("já enviou");
    expect(http.post.mock.calls[0][1].courseId).toBe(11);
  });

  it("página que não existe e falha de rede com tentar de novo", async () => {
    http.get.mockRejectedValueOnce(notFound());
    render(<Capture match={match} />);
    await screen.findByText("Esta página não está disponível");
    expect(screen.queryByText("Tentar novamente")).toBeNull();
    cleanup();
    http.get.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce({ data: capturePage });
    render(<Capture match={match} />);
    fireEvent.click(await screen.findByText("Tentar novamente"));
    await screen.findByText("Graduação no Polo Centro");
  });
});

describe("página de links do polo", () => {
  it("lista os links, descarta endereço perigoso e conta o clique", async () => {
    const beacon = vi.fn(() => true);
    Object.defineProperty(window.navigator, "sendBeacon", { value: beacon, configurable: true });
    http.get.mockResolvedValueOnce({ data: { ...capturePage, links: [
      { id: 1, kind: "whatsapp", label: "Falar no WhatsApp", href: "https://wa.me/556932221000" },
      { id: 2, kind: "capture", label: "Quero receber contato", href: "/p/polo-centro" },
      { id: 3, kind: "custom", label: "Perigoso", href: "javascript:alert(1)" },
    ] } });
    render(<Links match={match} />);
    const wa = (await screen.findByText("Falar no WhatsApp")).closest("a");
    expect(wa.getAttribute("href")).toBe("https://wa.me/556932221000");
    expect(wa.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("Quero receber contato").closest("a").getAttribute("target")).toBeNull();
    expect(screen.queryByText("Perigoso")).toBeNull();
    fireEvent.click(wa);
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon.mock.calls[0][0]).toMatch(/\/public\/polo-pages\/polo-centro\/links\/1\/clique$/);
  });

  it("sem links, diz que não há nada ainda; desligada, diz que não está disponível", async () => {
    http.get.mockResolvedValueOnce({ data: { ...capturePage, links: [] } });
    render(<Links match={match} />);
    await screen.findByText("Os links deste polo ainda não foram publicados.");
    expect(screen.queryByText(/Volte em breve/)).toBeNull();
    cleanup();
    http.get.mockRejectedValueOnce(notFound());
    render(<Links match={match} />);
    await screen.findByText("Esta página não está disponível");
  });
});

describe("Configurações > Captação > Páginas dos polos", () => {
  it("falha ao carregar: diz que falhou e tenta de novo", async () => {
    api.get.mockImplementation((url) => (url === "/courses" ? Promise.resolve({ data: [] }) : Promise.reject(new Error("rede"))));
    render(<PoloPages />);
    expect((await screen.findByRole("alert")).textContent).toContain("Não foi possível carregar as páginas.");
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/courses" ? [] : { pages: [], polos: [{ id: 1, name: "Polo Centro" }] } }));
    fireEvent.click(screen.getByText("Tentar de novo"));
    await screen.findByText(/Nenhuma página ainda/);
  });

  it("sem polo: explica e não deixa criar", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/courses" ? [] : { pages: [], polos: [] } }));
    render(<PoloPages />);
    await screen.findByText(/não está em nenhum polo/);
    expect(screen.getByText("Nova página").closest("button").disabled).toBe(true);
  });

  it("lista as páginas com os dois endereços e os números", async () => {
    const page = { id: 5, poloId: 1, poloName: "Polo Centro", slug: "polo-centro", title: "Graduação no Centro", captureEnabled: true, linksEnabled: false, welcomeEnabled: false, links: [], clicks: 7, views: 120, submissions: { today: 2, total: 9 } };
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/courses" ? [] : { pages: [page], polos: [{ id: 1, name: "Polo Centro" }] } }));
    render(<PoloPages />);
    await screen.findByText("Graduação no Centro");
    expect(screen.getByText(`${window.location.origin}/p/polo-centro`)).toBeTruthy();
    expect(screen.getByText(`${window.location.origin}/l/polo-centro`)).toBeTruthy();
    expect(screen.getByText(/Visitas: 120 · envios: 9 \(hoje: 2\) · taxa: 7,5% · cliques nos links: 7/)).toBeTruthy();
    expect(screen.getByLabelText("Baixar o QR Code do link da página de captura")).toBeTruthy();
    expect(screen.getByLabelText("Baixar o QR Code do link da página de links")).toBeTruthy();
    expect(screen.getByText("Links desligados")).toBeTruthy();
  });
});

const fullPage = {
  ...capturePage,
  coverUrl: "/public/polo-pages/polo-centro/capa?v=abc123",
  address: "Rua das Flores, 100", hours: "Segunda a sexta, das 8h às 18h", mapsUrl: "https://maps.app.goo.gl/x",
  highlights: ["Laboratório de informática", "Atendimento presencial"],
  faq: [{ q: "Preciso ir ao polo?", a: "Só nas provas e encontros marcados." }],
  courseGroups: [{ modality: "EAD", courses: [{ id: 11, name: "Pedagogia", modality: "EAD" }] }, { modality: "Outros cursos", courses: [{ id: 12, name: "Enfermagem", modality: null }] }],
  whatsapp: "556932221000",
};

describe("página de captura do polo 2.0", () => {
  it("mostra capa, destaques, cursos por formato, como funciona, local e perguntas", async () => {
    const beacon = vi.fn(() => true);
    Object.defineProperty(window.navigator, "sendBeacon", { value: beacon, configurable: true });
    http.get.mockResolvedValueOnce({ data: fullPage });
    const { container } = render(<Capture match={match} />);
    await screen.findByText("Graduação no Polo Centro");
    expect(container.querySelector(".pp-hero-img").getAttribute("src")).toMatch(/\/public\/polo-pages\/polo-centro\/capa\?v=abc123$/);
    expect(screen.getByText("Laboratório de informática")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "EAD" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Outros cursos" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Como funciona" })).toBeTruthy();
    expect(container.querySelectorAll(".pp-steps li")).toHaveLength(3);
    expect(screen.getByText(/Rua das Flores, 100/)).toBeTruthy();
    expect(screen.getByText("Segunda a sexta, das 8h às 18h")).toBeTruthy();
    expect(screen.getByText("Ver no mapa").closest("a").getAttribute("href")).toBe("https://maps.app.goo.gl/x");
    const summary = screen.getByText("Preciso ir ao polo?");
    expect(summary.closest("summary")).toBeTruthy();
    expect(summary.closest("details")).toBeTruthy();
    // the floating WhatsApp of the polo
    expect(screen.getAllByLabelText("Falar com o polo no WhatsApp")[0].getAttribute("href")).toMatch(/^https:\/\/wa\.me\/556932221000\?text=/);
    // one visit counted, and the description of the page
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon.mock.calls[0][0]).toMatch(/\/public\/polo-pages\/polo-centro\/visita$/);
    expect(document.querySelector('meta[name="description"]').getAttribute("content")).toContain("Graduação no Polo Centro");
  });

  it("tocar num curso escolhe o curso no formulário", async () => {
    http.get.mockResolvedValueOnce({ data: fullPage });
    render(<Capture match={match} />);
    const chip = await screen.findByRole("button", { name: "Enfermagem" });
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(chip);
    expect(screen.getByLabelText(/Curso de interesse/).value).toBe("12");
    expect(chip.getAttribute("aria-pressed")).toBe("true");
  });

  it("depois do envio mostra o botão de falar agora no WhatsApp e manda os UTMs novos", async () => {
    window.history.pushState({}, "", "/p/polo-centro?utm_content=video&utm_term=pedagogia&fbclid=abc&gclid=xyz");
    http.get.mockResolvedValueOnce({ data: fullPage });
    http.post.mockResolvedValueOnce({ data: { message: "Um consultor do polo fala com você." } });
    render(<Capture match={match} />);
    fireEvent.click(await screen.findByRole("button", { name: "Pedagogia" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Maria" } });
    fireEvent.change(screen.getByLabelText("WhatsApp com DDD"), { target: { value: "69999991234" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("Quero ser contatado", { selector: "form button" }));
    const wa = await screen.findByText("Falar agora no WhatsApp");
    expect(wa.closest("a").getAttribute("href")).toMatch(/^https:\/\/wa\.me\/556932221000/);
    expect(http.post.mock.calls[0][1]).toMatchObject({ courseId: 11, utm_content: "video", utm_term: "pedagogia", fbclid: "abc", gclid: "xyz" });
  });

  it("sem WhatsApp do polo não mostra os botões de WhatsApp", async () => {
    http.get.mockResolvedValueOnce({ data: { ...fullPage, whatsapp: null } });
    render(<Capture match={match} />);
    await screen.findByText("Graduação no Polo Centro");
    expect(screen.queryByLabelText("Falar com o polo no WhatsApp")).toBeNull();
  });

  it("a página de links mostra o endereço e o horário do polo", async () => {
    http.get.mockResolvedValueOnce({ data: { ...fullPage, links: [{ id: 1, kind: "site", label: "Site", href: "https://uni.br/" }] } });
    render(<Links match={match} />);
    await screen.findByText("Site");
    expect(screen.getByText("Segunda a sexta, das 8h às 18h")).toBeTruthy();
  });
});

describe("editor da página do polo", () => {
  it("tem as seções e a prévia mostra o título do rascunho", async () => {
    const page = { id: 5, poloId: 1, poloName: "Polo Centro", slug: "polo-centro", title: "Graduação no Centro", intro: "", captureEnabled: true, linksEnabled: true, welcomeEnabled: false, welcomeTemplate: "",
      links: [], clicks: 0, views: 0, submissions: { today: 0, total: 0 }, highlights: ["Perto do terminal"], faq: [], coverUrl: null };
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/courses" ? [] : { pages: [page], polos: [{ id: 1, name: "Polo Centro" }] } }));
    render(<PoloPages />);
    fireEvent.click(await screen.findByText("Editar"));
    ["Conteúdo", "Contato e local", "Perguntas", "Links", "Boas-vindas"].forEach((name) => expect(screen.getByRole("heading", { name })).toBeTruthy());
    const preview = screen.getByTestId("polo-page-preview");
    expect(preview.textContent).toContain("Graduação no Centro");
    expect(preview.textContent).toContain("Perto do terminal");
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: "Faça sua graduação no Centro" } });
    expect(screen.getByTestId("polo-page-preview").textContent).toContain("Faça sua graduação no Centro");
    fireEvent.click(screen.getByText("Adicionar pergunta"));
    fireEvent.change(screen.getByLabelText("Pergunta 1"), { target: { value: "Tem estacionamento?" } });
    fireEvent.change(screen.getByLabelText("Resposta 1"), { target: { value: "Sim, na rua do polo." } });
    expect(screen.getByTestId("polo-page-preview").textContent).toContain("Tem estacionamento?");
    expect(screen.getByText("Enviar foto")).toBeTruthy();
  });
});
