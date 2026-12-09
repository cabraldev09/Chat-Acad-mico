import React from "react";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Tables on the phone (390 px): nothing wider than the screen. A plain table carries the class pk-stack (styles/ui.css) and each
// cell says its column (data-label) or is the top of the card (data-main); an MUI table goes through components/ResponsiveTable.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve("motivo")) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { ApiTokens } from "../pages/Webhooks";
import { BatchPanel, MyBillets } from "../pages/Billets/Qr";
import CollectWindows from "../pages/Billets/CollectWindows";
import Onboarding from "../pages/Onboarding";
import Operacao from "../pages/Retention/Operacao";
import { ConfigPanel } from "../components/analytics/commercial";
import CourseMaterials from "../pages/CourseMaterials";
import DataRetention from "../pages/SettingsHub/DataRetention";
import MetaCosts from "../pages/SettingsHub/MetaCosts";
import Reseller from "../pages/SettingsHub/Reseller";
import { Summary as CatalogSummary } from "../pages/SettingsHub/CatalogBackup";
import SiteStats from "../pages/Statistics/SiteStats";
import TutorPanel from "../pages/Tutoria/TutorPanel";

if (!globalThis.ResizeObserver) globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

// example data only (fictitious names)
const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8, table: 8 }, border: { divider: "1px solid #ddd" }, palette: { cards: { background: "#fff" } } });
const admin = { id: 1, name: "Admin Exemplo", profile: "admin", role: "admin", queues: [] };
const mount = (node, routes, { user = admin, at = "/" } = {}) => {
  api.get.mockImplementation((url) => (url in routes ? Promise.resolve({ data: routes[url] }) : new Promise(() => {})));
  return render(
    <ThemeProvider theme={theme}>
      <AuthContext.Provider value={{ user }}>
        <MemoryRouter initialEntries={[at]}>{node}</MemoryRouter>
      </AuthContext.Provider>
    </ThemeProvider>
  );
};

// every body cell of the table says its column on the phone (or is the top of the card)
const expectStacked = (table) => {
  expect(table.classList.contains("pk-stack")).toBe(true);
  const cells = [...table.querySelectorAll("tbody td")];
  expect(cells.length).toBeGreaterThan(0);
  cells.forEach((td) => expect(td.hasAttribute("data-label") || td.getAttribute("data-main") === "1").toBe(true));
  // the column names on the phone are the same as the header of the desktop
  const heads = new Set([...table.querySelectorAll("thead th")].map((th) => th.textContent.trim()));
  cells.filter((td) => td.hasAttribute("data-label")).forEach((td) => expect(heads.has(td.getAttribute("data-label"))).toBe(true));
};
const tableNear = async (text) => (await screen.findByText(text)).closest("table");

describe("tabelas no celular: cada linha vira um cartão", () => {
  it("Tokens da API (Configurações > API): ResponsiveTable, com o nome de cada coluna", async () => {
    mount(<ApiTokens />, {
      "/api-tokens": [{ id: 1, name: "Integração Exemplo", tokenPrefix: "abc", scopes: ["leads:read"], poloIds: null, expiresAt: null, lastUsedAt: null }],
      "/api-tokens/scopes": [{ key: "leads:read", label: "Ler leads" }],
      "/polos": [],
    });
    const table = await tableNear("Integração Exemplo");
    expect(table.className).toMatch(/makeStyles-table/);
    const cells = [...table.querySelectorAll("tbody td")];
    expect(cells.slice(1, -1).map((td) => td.getAttribute("data-label"))).toEqual(["Token", "Pode", "Polos", "Validade", "Último uso"]);
  });

  it("Boletos: painel por tutor e a tela do tutor", async () => {
    mount(<BatchPanel id={3} />, {
      "/billets/batches/3/panel": { started: false, semCanal: [], tutors: [{ tutorId: 2, tutor: "Tutora Exemplo", number: { state: "ativo" }, counts: { pendente: 1, enviado: 2, falhou: 0, sem_canal: 0 }, estimate: { days: 1, finish: "2027-03-10", late: false } }] },
    });
    expectStacked(await tableNear("Tutora Exemplo"));
    cleanup();
    mount(<MyBillets />, { "/billets/mine": { number: null, students: [{ batchId: 1, studentId: 9, name: "Aluna Exemplo", month: "2027-03", monthName: "março de 2027", polo: "Polo Exemplo", state: "enviado" }] } });
    expectStacked(await tableNear("Aluna Exemplo"));
  });

  it("Boletos: avisos de uma janela de coleta", async () => {
    const win = { id: 7, poloId: 1, polo: "Polo Exemplo", startsAt: "2027-03-10T13:00:00Z", endsAt: "2027-03-10T14:30:00Z", status: "aguardando_aprovacao", createdBy: { id: 3, name: "Ana Exemplo" }, alertCount: 1, emailFailed: 0 };
    mount(<CollectWindows admin focusId={7} polos={[{ id: 1, name: "Polo Exemplo" }]} />, {
      "/billets/windows": { settings: { enabled: false, leadMin: 15, waitMin: 10, max: 3, ttlMin: 30 }, windows: [win] },
      "/billets/windows/7": { ...win, log: [{ id: 1, kind: "janela_proxima", channel: "sino", recipient: "usuário 9", sentAt: "2027-03-10T12:45:00Z", result: "entregue" }] },
    });
    expectStacked(await tableNear("usuário 9"));
  });

  it("Ambientação: painel por tutor", async () => {
    mount(<Onboarding embedded />, {
      "/onboarding": [],
      "/onboarding/rules": { slaHours: 24 },
      "/onboarding/stats": { avgFirstContactHours: 3, withinSlaShare: 80, slaHours: 24, totals: { late: 0, withoutTutor: 0, done: 4 }, weeks: [], byTutor: [{ tutorId: 2, name: "Tutora Exemplo", active: 3, late: 1, doneLast30: 2, avgFirstContactHours: 5 }] },
    });
    expectStacked(await tableNear("Tutora Exemplo"));
  });

  it("Retenção: operação por tutor", async () => {
    mount(<Operacao />, {
      "/retention/operations": {
        perDay: [], answeredOnlyDays: [], atRisk: 0,
        sent: { total: 3, nps: 1, risk: 1, remat: 1, custom: 0, failed: 0 },
        survey: { answered: 1, sent: 2, responseRate: 50, medianAnswerMin: 10, pending: 0, detractors: 0, avgHandleHours: null, handled: 0 },
        byTutor: [{ id: 2, name: "Tutora Exemplo", sent: 3, surveys: 1, answered: 1, responseRate: 100, detractors: 0, pending: 1, atRisk: 0 }],
      },
    });
    expectStacked(await tableNear("Tutora Exemplo"));
  });

  it("Gestão comercial: horário de trabalho, um dia por linha no celular", async () => {
    mount(<ConfigPanel config={{ activeWindowMinutes: 30, dailyMessagesTarget: 0, dailyAttendancesTarget: 0, schedules: {} }} consultants={[{ user: { id: 5, name: "Consultor Exemplo" } }]} onSaved={() => {}} />, {});
    const table = await tableNear("Consultor Exemplo");
    expectStacked(table);
    expect(table.classList.contains("pk-stack-1")).toBe(true);
  });

  it("Cursos e materiais: a lista de cursos", async () => {
    mount(<Route path="/cursos/:id?" component={CourseMaterials} />, {
      "/course-materials": { canManage: true, courses: [{ id: 4, name: "Curso Exemplo", semesters: 8, mec: { formato: "EAD", semPratica: true, percentualPresencial: 0 }, approvedText: null, prints: 0, waiting: 0, active: true }] },
    }, { at: "/cursos" });
    const table = await tableNear("Curso Exemplo");
    expectStacked(table);
    expect(table.className).not.toMatch(/(^|\s)min-w-/);
  });

  it("Retenção de dados: execuções", async () => {
    mount(<DataRetention />, {
      "/data-retention": { conversationDays: 0, audioDays: 0, suggested: { conversationDays: 730, audioDays: 180 }, limits: { min: 30, max: 3650 }, runs: [{ id: 1, startedAt: "2027-03-10T12:00:00Z", finishedAt: "2027-03-10T12:01:00Z", mode: "simulation", audioFiles: 1, conversations: 2, conversationMessages: 3, filesDeleted: 0, error: null }] },
    });
    expectStacked(await tableNear("Simulação"));
  });

  it("Revenda: um cartão por cliente, cada número com o nome da coluna", async () => {
    mount(<Reseller />, {
      "/revenda/clientes": { ativo: true, pedidos: [], clientes: [{ cliente: "cliente-exemplo", dominio: "cliente-exemplo.exemplo.test", plano: "Polo", estado: "ativo", saude: "ok", metricas: { polos: 2, usuarios: 5, conexoes: 2, conexoesLigadas: 1, mensagensNoMes: 120, iaTokensNoMes: 3000, versao: "1.0" } }] },
    });
    expectStacked(await tableNear("cliente-exemplo"));
  });

  it("Cópia do catálogo: o resumo da importação vira cartões no celular", () => {
    render(<CatalogSummary data={{ dryRun: true, tables: { Courses: { created: 3, skipped: 1, errors: [] } }, files: { copied: 0, skipped: 0 } }} />);
    expectStacked(screen.getByText("Já existem").closest("table"));
  });

  it("Custos da Meta: tarifas e gasto por categoria e por número", async () => {
    mount(<MetaCosts />, {
      "/meta/costs": {
        currency: "USD", updatedAt: "2027-03-10T12:00:00Z", total: 1, today: 0, volume: 2, freeVolume: 1, month: null, estimate: null,
        accounts: [{ ok: true, wabaId: "1", name: "Conta Exemplo", connections: ["Oficial"] }],
        pricing: { country: "BR", date: "2027-01-01", rules: ["Regra exemplo"], rates: [{ category: "MARKETING", label: "Marketing", note: "Nota", usd: 0.0625 }] },
        byDay: [], byCategory: [{ category: "marketing", label: "Marketing exemplo", volume: 1, cost: 1 }], byNumber: [],
      },
    });
    expectStacked(await tableNear("Nota"));
    expectStacked(await tableNear("Marketing exemplo"));
    expectStacked(await tableNear("Nada no período."));
  });

  it("Estatísticas do site: de onde vieram", async () => {
    mount(<SiteStats />, {
      "/site/stats": { days: 30, totals: { visit: 10, demo_click: 2, demo_sent: 1, rate: 10 }, sources: [{ source: "origem-exemplo", visit: 10, demo_click: 2, demo_sent: 1 }] },
      "/site/demo-requests": { rows: [], open: 0 },
    });
    expectStacked(await tableNear("origem-exemplo"));
  });

  it("Tutoria: desempenho por tutor", async () => {
    mount(<TutorPanel />, {
      "/tutoria/panel": { tutors: [{ tutorId: 2, name: "Tutora Exemplo", students: 3, contacted: 2, enrolled: 2, done: 1, doneRate: 50, firstContactMedianHours: 4, noContactYet: 1, late: 0, idle: 0, calls: 0, unread: 0 }] },
    });
    const table = await tableNear("Tutora Exemplo");
    expectStacked(table);
    await waitFor(() => expect(table.querySelector("td[data-label='Sem 1º contato']").getAttribute("style")).toMatch(/var\(--c-lost\)/));
  });
});

describe("a regra do celular está no estilo que toda tela carrega", () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const ui = fs.readFileSync(path.resolve(dir, "../styles/ui.css"), "utf8");
  const overview = fs.readFileSync(path.resolve(dir, "../styles/overview.css"), "utf8");
  it("ui.css empilha a tabela pk-stack até 720 px, com o nome da coluna e toque de 44 px", () => {
    const block = ui.slice(ui.indexOf("@media (max-width: 720px)"));
    expect(block).toMatch(/table\.pk-stack:not\(\.pk-table\) thead/);
    expect(block).toMatch(/td\[data-label\]::before \{ content: attr\(data-label\)/);
    expect(block).toMatch(/min-width: 0 !important/);
    expect(block).toMatch(/min-height: var\(--touch-min, 44px\)/);
  });
  it("o ranking da Visão geral não fica em uma linha só (nowrap) no celular", () => {
    const block = overview.slice(overview.indexOf("@media (max-width: 720px)"));
    expect(block).toMatch(/\.ov-table td \{[^}]*white-space: normal/);
  });
});
