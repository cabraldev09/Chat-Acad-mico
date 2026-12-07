import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Switch } from "react-router-dom";

// Primeiro acesso: o administrador de uma instalação sem polo cadastra os polos antes do resto. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("../config", () => ({ getBackendUrl: () => "http://api.test/" }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Home from "../routes/Home";
import Setup from "../pages/Setup";
import SiaaCodesNotice from "../components/SiaaCodesNotice";

const admin = { id: 1, profile: "admin", role: "admin" };
const coord = { id: 2, profile: "user", role: "coordenacao" };

let status;
let prefs;
let polos;
beforeEach(() => {
  status = { steps: { company: true, polos: false, team: false, whatsapp: false, ai: false }, ready: false, company: { name: "Rede Teste", configured: true }, institutions: [], polos: 0, team: { total: 0, invited: 0 }, connections: [], ai: { key: false, agents: [] }, siaa: { on: false, missing: 0, codes: {} } };
  prefs = {};
  polos = [];
  try { window.localStorage.removeItem("setup_polos_ok"); } catch (e) { /* no storage here */ }
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/setup/status" ? status : url === "/me/preferences" ? prefs : url === "/polos" ? polos : {} }));
  api.post.mockImplementation(() => Promise.resolve({ data: {} }));
  api.put.mockImplementation(() => Promise.resolve({ data: {} }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const app = (ui, { user = admin, path = "/", configured = true } = {}) => render(
  <AuthContext.Provider value={{ user }}>
    <CompanyContext.Provider value={{ company: { configured }, loaded: true, reload: () => Promise.resolve() }}>
      <MemoryRouter initialEntries={[path]}>
        <Switch>
          <Route exact path="/tickets"><div>as conversas</div></Route>
          <Route exact path="/implantacao" render={({ location }) => <div>assistente{location.search}</div>} />
          <Route>{ui}</Route>
        </Switch>
      </MemoryRouter>
    </CompanyContext.Provider>
  </AuthContext.Provider>
);

describe("primeiro acesso", () => {
  it("administrador sem polo ativo abre o assistente no passo Polos", async () => {
    app(<Home />);
    await screen.findByText("assistente?passo=polos");
  });

  it("antes do resto: mesmo com a empresa ainda por configurar", async () => {
    app(<Home />, { configured: false });
    await screen.findByText("assistente?passo=polos");
  });

  it("quem adiou vai para as conversas", async () => {
    prefs = { polosSetupLater: true };
    app(<Home />);
    await screen.findByText("as conversas");
  });

  it("com polo cadastrado vai para as conversas", async () => {
    status = { ...status, steps: { ...status.steps, polos: true } };
    app(<Home />);
    await screen.findByText("as conversas");
  });

  it("quem não é administrador não vê o passo nem consulta a implantação", async () => {
    app(<Home />, { user: coord });
    await screen.findByText("as conversas");
    expect(api.get).not.toHaveBeenCalledWith("/setup/status");
  });

  it("falha do servidor não trava a entrada", async () => {
    api.get.mockImplementation(() => Promise.reject(new Error("fora do ar")));
    app(<Home />);
    await screen.findByText("as conversas");
  });
});

const setup = (path = "/implantacao?passo=polos") => render(<MemoryRouter initialEntries={[path]}><Switch><Route exact path="/tickets"><div>as conversas</div></Route><Route><Setup /></Route></Switch></MemoryRouter>);

describe("passo Polos do assistente", () => {
  it("abre no passo pedido, antes da empresa", async () => {
    status = { ...status, steps: { ...status.steps, company: false } };
    setup();
    await screen.findByText("Cadastrar polo");
  });

  it("cadastra nome, cidade, UF e o código SIAA (só dígitos)", async () => {
    setup();
    await screen.findByText("Cadastrar polo");
    fireEvent.change(screen.getByLabelText("Nome do polo"), { target: { value: "Centro" } });
    fireEvent.change(screen.getByLabelText("Cidade"), { target: { value: "Porto Velho" } });
    fireEvent.change(screen.getByLabelText("UF"), { target: { value: "ro" } });
    fireEvent.change(screen.getByLabelText("Código no SIAA (opcional)"), { target: { value: "18a93x" } });
    fireEvent.click(screen.getByText("Cadastrar polo"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/polos", { name: "Centro", city: "Porto Velho", state: "RO", siaaCode: "1893" }));
  });

  it("“Fazer depois” guarda a escolha e leva às conversas, sem travar", async () => {
    setup();
    fireEvent.click(await screen.findByText("Fazer depois"));
    await screen.findByText("as conversas");
    expect(api.put).toHaveBeenCalledWith("/me/preferences", { polosSetupLater: true });
  });

  it("com a área de boletos ligada, o polo sem código aparece como pendência; desligada, não", async () => {
    polos = [{ id: 3, name: "Centro" }, { id: 4, name: "Norte" }];
    status = { ...status, steps: { ...status.steps, polos: true }, siaa: { on: true, missing: 1, codes: { 3: "1893" } } };
    setup();
    await screen.findByText(/SIAA 1893/);
    expect(screen.getByText(/falta o código SIAA/)).toBeTruthy();
    expect(screen.queryByText("Fazer depois")).toBeNull();
    cleanup();
    status = { ...status, siaa: { on: false, missing: 0, codes: {} } };
    setup();
    await screen.findByText("Centro");
    expect(screen.queryByText(/falta o código SIAA/)).toBeNull();
  });
});

describe("aviso do código SIAA", () => {
  const notice = (missing) => render(<MemoryRouter><SiaaCodesNotice missing={missing} /></MemoryRouter>);

  it("conta os polos e leva a Boletos dos alunos", () => {
    notice(3);
    expect(screen.getByText("Falta o código SIAA de 3 polos")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/configuracoes?secao=boletos");
    cleanup();
    notice(1);
    expect(screen.getByText("Falta o código SIAA de 1 polo")).toBeTruthy();
  });

  it("some quando não falta nenhum (ou a área está desligada)", () => {
    expect(notice(0).container.textContent).toBe("");
    cleanup();
    expect(notice(undefined).container.textContent).toBe("");
  });
});
