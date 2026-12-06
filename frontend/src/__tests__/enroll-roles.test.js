import fs from "fs";
import path from "path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock("../pages/CRM/EnrollDialog", () => ({ default: () => null }));
vi.mock("../pages/CRM/ProposalStudio", () => ({ default: () => null }));
vi.mock("../components/Copilot/Settings", () => ({ default: () => null }));
import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { canEnrollLead } from "../utils/access";
import Copilot from "../components/Copilot";

// the Copiloto keeps "open" in localStorage between mounts: every test starts with it closed (the click on the pill opens it)
beforeEach(() => { try { if (window.localStorage) window.localStorage.setItem("copilot_open", "0"); } catch (e) { /* no storage here: it starts closed anyway */ } });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

// N-1: the server answers 403 to the tutor, the academic and the relationship roles when they confirm or undo an enrollment; the screens
// do not offer them the button of the Copiloto nor the question of the transfer to the tutoring
describe("quem confirma matrícula", () => {
  it("administração, coordenação e consultor; o papel que não existe é consultor (como no servidor); tutor, acadêmico e relacionamento não", () => {
    expect(canEnrollLead({ profile: "admin", role: "tutor" })).toBe(true);
    expect(canEnrollLead({ profile: "user", role: "coordenacao" })).toBe(true);
    expect(canEnrollLead({ profile: "user", role: "consultor" })).toBe(true);
    expect(canEnrollLead({ profile: "user" })).toBe(true);
    expect(canEnrollLead({ profile: "user", role: "estranho" })).toBe(true);
    for (const role of ["tutor", "academico", "relacionamento"]) expect(canEnrollLead({ profile: "user", role }), role).toBe(false);
    expect(canEnrollLead(null)).toBe(false);
    expect(canEnrollLead(undefined)).toBe(false);
  });
});

const step = { key: "enroll", label: "Matrícula", done: false };
const data = { enabled: true, hasLead: true, leadId: 5, steps: [step], current: "enroll", aiAvailable: true, aiNote: "", canManage: false };
const mount = (user) => render(<AuthContext.Provider value={{ user }}><Copilot ticket={{ id: 7, status: "open", userId: 1, aiActive: false }} /></AuthContext.Provider>);

// the steps open under the pill of the current step (one test per role: each one renders its own Copiloto and the cleanup runs between them)
const openSteps = async () => {
  const pill = await screen.findByText("Matrícula");
  fireEvent.click(pill);
  await screen.findByLabelText("Próxima etapa", {}, { timeout: 4000 });
};

describe("botão \"Registrar matrícula\" do Copiloto", () => {
  it.each(["consultor", "coordenacao"])("aparece para %s", async (role) => {
    api.get.mockResolvedValue({ data });
    mount({ id: 1, profile: "user", role });
    await openSteps();
    expect(screen.getByRole("button", { name: "Registrar matrícula" })).toBeTruthy();
  });
  it.each(["tutor", "academico", "relacionamento"])("não aparece para %s", async (role) => {
    api.get.mockResolvedValue({ data });
    mount({ id: 2, profile: "user", role });
    await openSteps();
    expect(screen.queryByRole("button", { name: "Registrar matrícula" })).toBeNull();
  });
});

describe("transferência para a tutoria", () => {
  it("a pergunta \"O aluno se matriculou?\" só é feita a quem pode confirmar a matrícula (o tutor, o acadêmico e o relacionamento não a veem)", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../components/TransferTicketModal/index.js"), "utf8");
    expect(src).toMatch(/if \(!enrollAsk && department === "role:tutoria" && canEnrollLead\(user\)\) \{/);
    expect(src).toMatch(/import \{ canEnrollLead \} from "..\/..\/utils\/access"/);
  });
});
