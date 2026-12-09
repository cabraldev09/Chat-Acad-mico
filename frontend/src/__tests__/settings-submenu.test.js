import React from "react";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Switch, useLocation } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";
import createAppTheme from "../theme";

// Configurações com o submenu à esquerda: as listas que eram páginas próprias (usuários, polos, filas, etiquetas, partes do CRM, API)
// abrem no painel ao lado do menu, conforme o perfil. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve("x")) }));
// a moldura de sempre (a nova é o padrão desde a T06 e tem os próprios testes em settings-v2): a chave desligada de propósito
vi.mock("../context/Company/CompanyContext", () => ({ useCompany: () => ({ company: { name: "Exemplo", uiV2: { config: false } }, refresh: vi.fn() }) }));
// the embedded pages: a stand-in that says whether it was drawn inside the panel
const stub = vi.hoisted(() => (name) => async () => {
  const R = await import("react");
  const { EmbeddedContext } = await import("../components/MainContainer");
  return { default: () => { const embedded = R.useContext(EmbeddedContext); return R.createElement("div", { "data-testid": "page" }, `${name}${embedded ? " (no painel)" : ""}`); } };
});
vi.mock("../pages/Users", stub("Usuários"));
vi.mock("../pages/Polos", stub("Polos"));
vi.mock("../pages/Queues", stub("Filas"));
vi.mock("../pages/Tags", stub("Etiquetas"));
vi.mock("../pages/Webhooks", stub("API"));
vi.mock("../pages/CRM/Settings", async (importOriginal) => {
  const real = await importOriginal();
  const R = await import("react");
  const { EmbeddedContext } = await import("../components/MainContainer");
  return { ...real, default: ({ only }) => { const embedded = R.useContext(EmbeddedContext); return R.createElement("div", { "data-testid": "page" }, `CRM parte ${only}${embedded ? " (no painel)" : ""}`); } };
});

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import SettingsHub from "../pages/SettingsHub";
import toSettings from "../routes/toSettings";

const theme = createAppTheme("light");
const admin = { id: 1, profile: "admin", role: "admin", queues: [] };
const coord = { id: 2, profile: "coordenacao", role: "coordenacao", queues: [] };

beforeEach(() => { api.get.mockImplementation(() => Promise.resolve({ data: [] })); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const Where = () => { const { pathname, search } = useLocation(); return <div data-testid="where">{pathname}{search}</div>; };
const hub = (user, url) => render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user }}>
      <WhatsAppsContext.Provider value={{ whatsApps: [] }}>
        <MemoryRouter initialEntries={[url]}><SettingsHub /><Where /></MemoryRouter>
      </WhatsAppsContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
);
const railLabels = () => [...document.querySelectorAll('nav[aria-label="Grupos de configurações"] button')].map((b) => b.querySelector("span span").textContent);

describe("Submenu das Configurações", () => {
  it("o administrador vê as listas da equipe, do CRM e a API no menu à esquerda; o grupo de atalhos antigo sumiu", () => {
    hub(admin, "/configuracoes?secao=geral");
    const labels = railLabels();
    for (const l of ["Usuários", "Polos e equipes", "Filas", "Etiquetas", "Etapas do funil", "Funis", "Cursos", "Universidades", "Modelos de proposta", "Campos e listas", "API e webhooks"]) expect(labels).toContain(l);
    expect(labels).not.toContain("Equipe e cadastros");
  });
  it("a coordenação vê a equipe e o CRM, mas não a API e webhooks (só do administrador)", () => {
    hub(coord, "/configuracoes?secao=integracoes");
    const labels = railLabels();
    expect(labels).toContain("Usuários");
    expect(labels).toContain("Modelos de proposta");
    expect(labels).not.toContain("API e webhooks");
    expect(screen.queryByText(/^API/)).toBeNull();
  });
  it("?secao=usuarios abre Usuários no painel, com o menu à esquerda ainda visível", async () => {
    hub(admin, "/configuracoes?secao=usuarios");
    expect(await screen.findByTestId("page")).toHaveProperty("textContent", "Usuários (no painel)");
    expect(railLabels().length).toBeGreaterThan(10);
    expect(document.querySelector('nav button[aria-current="true"]').textContent).toMatch(/Usuários/);
  });
  it("cada parte do CRM abre sozinha; o link antigo ?secao=cadastros cai em Usuários", async () => {
    hub(admin, "/configuracoes?secao=propostas");
    expect(await screen.findByTestId("page")).toHaveProperty("textContent", "CRM parte 3 (no painel)");
    cleanup();
    hub(admin, "/configuracoes?secao=cadastros");
    expect(await screen.findByTestId("page")).toHaveProperty("textContent", "Usuários (no painel)");
  });
});

describe("CRM/Settings em partes", () => {
  it("com only, mostra só a parte pedida, sem a barra de abas nem o título da página antiga", async () => {
    const real = await vi.importActual("../pages/CRM/Settings");
    const Crm = real.default;
    api.get.mockImplementation(() => Promise.resolve({ data: [] }));
    render(
      <ThemeProvider theme={theme}>
        <AuthContext.Provider value={{ user: admin }}>
          <MemoryRouter><Crm only={0} /></MemoryRouter>
        </AuthContext.Provider>
      </ThemeProvider>
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/crm/options"));
    expect(document.querySelectorAll('[role="tab"]').length).toBe(0);
    expect(screen.queryByText("Funil, cursos e propostas")).toBeNull();
  });
});

describe("Endereços antigos", () => {
  it("/crm/config, /users e /integrations levam ao item do submenu, mantendo o resto da consulta", async () => {
    const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../routes/index.js"), "utf8");
    for (const [route, comp, secao] of [["/users", "ToUsers", "usuarios"], ["/polos", "ToPolos", "polos"], ["/Queues", "ToQueues", "filas"], ["/tags", "ToTags", "etiquetas"], ["/integrations", "ToIntegrations", "integracoes"], ["/crm/config", "ToCrmLists", "etapas"]]) {
      expect(src).toContain(`path="${route}" component={${comp}}`);
      expect(src).toContain(`const ${comp} = toSettings("${secao}")`);
    }
    const To = toSettings("etapas");
    render(<MemoryRouter initialEntries={["/crm/config?aba=2"]}><Switch><Route exact path="/crm/config" component={To} /></Switch><Where /></MemoryRouter>);
    expect(screen.getByTestId("where").textContent).toBe("/configuracoes?secao=etapas&aba=2");
  });
});
