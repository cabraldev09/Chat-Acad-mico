import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve("motivo do teste")) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import Billets from "../pages/Billets";
import { csvCell, toCsv, relationSummary } from "../pages/Billets/relation";
import BilletSettings from "../pages/SettingsHub/BilletSettings";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// ESP-021: example data only (fictitious names and numbers)
const overview = (me) => ({ polos: [{ id: 1, name: "Polo Exemplo", code: "PX" }], me, batches: [] });
const cycle = {
  cycle: { id: 3, month: "2027-02", poloId: 1, status: "aberto", statusImportedAt: "2027-02-01T12:00:00Z" },
  counts: { students: 1, active: 1, ok: 1, conferir: 0, bloqueado: 0, semBoleto: 0, semContato: 0, semSituacao: 0, cobrancas: 0, totalCents: 19900 },
  students: [{ id: 9, name: "Aluno Exemplo", rgm: "123", active: true, siaaStatus: "Matriculado", adjusted: false, hasWhatsapp: true, hasEmail: true, talkedBefore: true, optOut: false, optIn: true, optInSource: "matricula" }],
  billets: [{ id: 21, studentId: 9, kind: "mensal", check: "ok", reason: null, rgm: "123", amountCents: 19900, dueDate: "2027-02-10", hasPdf: true, confirmed: false, charged: false }],
  pending: [],
  batches: [{ id: 5, kind: "mensal", status: "aguardando", students: 1, totalCents: 19900 }],
};
const batch = {
  id: 5, kind: "mensal", status: "aguardando", poloId: 1, polo: "Polo Exemplo", month: "2027-02", monthName: "fevereiro de 2027",
  summary: { students: 1, totalCents: 19900, whatsapp: 1, confirmacao: 0, email: 1, leftOut: 0, officialNumber: true, mailConfigured: true },
  templateName: "boleto_mensalidade_v1", items: [{ billetId: 21, studentId: 9, name: "Aluno Exemplo", amountCents: 19900, dueDate: "2027-02-10", whatsapp: "whatsapp", email: true, reason: null }],
  sample: [], history: [{ action: "criado", at: "2027-02-01T12:00:00Z", by: "Admin" }],
};
const routeGets = (me) => (url) => {
  if (url === "/billets") return Promise.resolve({ data: overview(me) });
  if (url.startsWith("/billets/cycles/")) return Promise.resolve({ data: cycle });
  if (/^\/billets\/months\/[0-9-]+\/polos$/.test(url)) return Promise.resolve({ data: monthPolos });
  if (/^\/billets\/months\/[0-9-]+\/summary$/.test(url)) return Promise.resolve({ data: summaryOf });
  if (url === "/billets/batches/5") return Promise.resolve({ data: batch });
  if (url === "/billets/senders") return Promise.resolve({ data: { senders: [] } });
  return Promise.reject(new Error(`não esperado: ${url}`));
};
const summaryOf = { month: "2027-02", polos: [{ id: 1, name: "Polo Exemplo", siaaCode: "1893", selected: true, imported: true, students: 1, billets: { ok: 1, conferir: 0, bloqueado: 0, semBoleto: 0 }, batches: { rascunho: 0, aguardando: 1, aprovado: 0, concluido: 0 }, sends: { total: 0, delivered: 0, sent: 0, failed: 0, queued: 0 } }] };
const openTab = (name) => fireEvent.click(screen.getByRole("tab", { name: new RegExp(name) }));
// 2B: the polos of the month (one without the code of the SIAA)
const monthPolos = {
  month: "2027-02", term: "2027/1",
  polos: [
    { id: 1, name: "Polo Exemplo", siaaCode: "1893", selected: false, selectedBy: null, selectedAt: null, cycleId: 3, imported: null },
    { id: 2, name: "Polo Sem Codigo", siaaCode: "", selected: false, selectedBy: null, selectedAt: null, cycleId: null, imported: null },
  ],
};
const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const mount = (path = "/boletos") => render(<ThemeProvider theme={theme}><AuthContext.Provider value={{ user: { id: 1, profile: "admin", queues: [] } }}><MemoryRouter initialEntries={[path]}><Billets /></MemoryRouter></AuthContext.Provider></ThemeProvider>);

describe("CSV exportado e resumo da importação", () => {
  it("célula que começa com = + - @ sai com aspas simples antes (U-06)", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+5511900000001")).toBe("'+5511900000001");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@x")).toBe("'@x");
    expect(csvCell("Aluno; Teste")).toBe('"Aluno; Teste"');
    expect(csvCell(null)).toBe("");
    expect(toCsv([["a", "=b"]])).toBe("\uFEFFa;'=b\r\n");
  });
  it("o resumo só tem contagens e números de linha", () => {
    const text = relationSummary({ read: 11, active: 9, created: 9, updated: 2, invalidPhone: 2, noEmail: 1, ignored: 1, divergences: [{ line: 13, field: "celular" }] });
    expect(text).toBe("11 aluno(s) lido(s) · 9 ativo(s) · 9 novo(s) no CRM · 2 atualizado(s) · 2 celular(es) inválido(s) · 1 sem e-mail · 1 linha(s) ignorada(s) · 1 divergência(s) de contato (linhas 13)");
  });
  it("o resumo conta quem mudou de polo e aponta as linhas recusadas pelo número (contrato errors/warnings)", () => {
    const text = relationSummary({ read: 3, active: 2, created: 0, updated: 3, movedPolo: 1, invalidPhone: 0, noEmail: 0, ignored: 2, divergences: [], errors: [{ line: 7, code: "rgm_repetido" }, { line: 9, code: "rgm_invalido" }], warnings: [{ line: 5, code: "mudou_de_polo" }] });
    expect(text).toContain("1 mudaram de polo");
    expect(text).toContain("2 linha(s) recusada(s) (linhas 7, 9)");
  });
});

describe("tela Boletos", () => {
  it("área desligada: explica onde ligar", async () => {
    api.get.mockRejectedValue({ response: { status: 404, data: {} } });
    mount();
    await waitFor(() => expect(screen.getByText("A área de boletos está desligada.")).toBeTruthy());
  });

  it("coordenação só lê: sem importar, sem ajustar, sem opt-in, sem montar lote", async () => {
    api.get.mockImplementation(routeGets({ admin: false, approver: false, coordination: true }));
    mount();
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    expect(screen.queryByRole("tab", { name: /Importar/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: /Polos e números/ })).toBeNull();
    await waitFor(() => expect(screen.getByText("Aluno Exemplo")).toBeTruthy());
    expect(screen.queryByText("PDFs dos boletos")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Aluno Exemplo" }));
    expect(screen.queryByRole("button", { name: "Ajustar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Opt-in" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Dar baixa/ })).toBeNull();
    expect(screen.queryByText("Montar lote do mês")).toBeNull();
    expect(screen.getByRole("button", { name: "PDF de Aluno Exemplo" })).toBeTruthy();
  });

  it("administrador vê a importação e as ações dos alunos", async () => {
    api.get.mockImplementation(routeGets({ admin: true, approver: false, coordination: false }));
    mount();
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    openTab("Importar");
    await waitFor(() => expect(screen.getByText("PDFs dos boletos")).toBeTruthy());
    // the reader of the spreadsheet (Construtor 2, pages/Billets/siaaRelacao.js) is plugged in: the button is on
    expect(screen.getByRole("button", { name: "Relação do SIAA" }).disabled).toBe(false);
    expect(screen.queryByText(/A leitura da planilha do SIAA chega na próxima entrega/)).toBeNull();
    openTab("Alunos");
    await waitFor(() => expect(screen.getByText("Aluno Exemplo")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Detalhes de Aluno Exemplo" }));
    await waitFor(() => expect(screen.getByText("Ajustar")).toBeTruthy());
    expect(screen.getByText("Retirar opt-in")).toBeTruthy();
  });

  it("2B: o administrador marca os polos do envio do mês; polo sem código SIAA fica fora, com aviso", async () => {
    api.get.mockImplementation(routeGets({ admin: true, approver: false, coordination: false }));
    api.put.mockResolvedValue({ data: { ...monthPolos, polos: [{ ...monthPolos.polos[0], selected: true, selectedBy: 1, selectedAt: "2027-02-01T12:00:00Z" }, monthPolos.polos[1]] } });
    mount();
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    openTab("Polos e números");
    await waitFor(() => expect(screen.getByTestId("month-polos")).toBeTruthy());
    expect(screen.getByText(/semestre 2027\/1/)).toBeTruthy();
    expect(screen.getByText(/sem código do SIAA: fica fora do ciclo/)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Enviar o polo Polo Sem Codigo" }).disabled).toBe(true);
    const save = screen.getByRole("button", { name: "Salvar seleção" });
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Enviar o polo Polo Exemplo" }));
    fireEvent.click(save);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith(expect.stringMatching(/^\/billets\/months\/[0-9-]+\/selection$/), { poloIds: [1] }));
  });

  it("QA-B03: desmarcar um polo com lote em rascunho salva com aviso de sucesso e avisa que o rascunho fica parado", async () => {
    const { toast } = await import("react-toastify");
    const withDraft = { ...monthPolos, polos: [{ ...monthPolos.polos[0], selected: true, draftBatches: 1 }, monthPolos.polos[1]] };
    api.get.mockImplementation((url) => (/^\/billets\/months\/[0-9-]+\/polos$/.test(url) ? Promise.resolve({ data: withDraft }) : routeGets({ admin: true, approver: false, coordination: false })(url)));
    api.put.mockResolvedValue({ data: { ...withDraft, polos: [{ ...withDraft.polos[0], selected: false }, withDraft.polos[1]] } });
    mount();
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    openTab("Polos e números");
    await waitFor(() => expect(screen.getByTestId("month-polos")).toBeTruthy());
    fireEvent.click(screen.getByRole("checkbox", { name: "Enviar o polo Polo Exemplo" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar seleção" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Seleção salva."));
    expect(toast.warn).toHaveBeenCalledWith(expect.stringMatching(/^Polo Exemplo: o polo saiu do envio; o rascunho do lote fica parado/));
    await waitFor(() => expect(screen.getByText("rascunho de lote parado: o polo está fora do envio")).toBeTruthy());
  });

  it("QA-B03: marcar um polo só confirma o salvamento, sem aviso de rascunho", async () => {
    const { toast } = await import("react-toastify");
    api.get.mockImplementation(routeGets({ admin: true, approver: false, coordination: false }));
    api.put.mockResolvedValue({ data: { ...monthPolos, polos: [{ ...monthPolos.polos[0], selected: true }, monthPolos.polos[1]] } });
    mount();
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    openTab("Polos e números");
    await waitFor(() => expect(screen.getByTestId("month-polos")).toBeTruthy());
    fireEvent.click(screen.getByRole("checkbox", { name: "Enviar o polo Polo Exemplo" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar seleção" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Seleção salva."));
    expect(toast.warn).not.toHaveBeenCalled();
  });

  it("QA-B01: lote em rascunho sem nenhum aluno com canal: o botão fica desligado e a tela diz o motivo real", async () => {
    const noChannel = { ...batch, status: "rascunho", summary: { ...batch.summary, students: 0, totalCents: 0, whatsapp: 0, email: 0, leftOut: 2 }, items: [{ ...batch.items[0], whatsapp: null, email: false, reason: "sem opt-in" }, { ...batch.items[0], billetId: 22, studentId: 10, whatsapp: null, email: false, reason: "sem opt-in" }] };
    api.get.mockImplementation((url) => (url === "/billets/batches/5" ? Promise.resolve({ data: noChannel }) : routeGets({ admin: true, approver: false, coordination: false })(url)));
    mount("/boletos?lote=5");
    await waitFor(() => expect(screen.getByTestId("batch-no-channel")).toBeTruthy());
    expect(screen.getByTestId("batch-no-channel").textContent).toMatch(/Nenhum aluno deste lote tem canal de envio/);
    expect(screen.getByRole("button", { name: "Enviar para aprovação" }).disabled).toBe(true);
    cleanup();

    // with a student who has a channel the button is on and nothing is said
    api.get.mockImplementation((url) => (url === "/billets/batches/5" ? Promise.resolve({ data: { ...batch, status: "rascunho" } }) : routeGets({ admin: true, approver: false, coordination: false })(url)));
    mount("/boletos?lote=5");
    await waitFor(() => expect(screen.getByRole("button", { name: "Enviar para aprovação" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Enviar para aprovação" }).disabled).toBe(false);
    expect(screen.queryByTestId("batch-no-channel")).toBeNull();
  });

  it("QA-B01: a recusa do servidor por falta de canal tem texto próprio", async () => {
    const pt = (await import("../translate/languages/pt")).messages.pt.translations.backendErrors;
    expect(pt.ERR_BILLET_BATCH_NO_CHANNEL).toMatch(/canal de envio/);
    expect(pt.ERR_BILLET_BATCH_NO_CHANNEL).not.toBe(pt.ERR_BILLET_BATCH_EMPTY);
  });

  it("2B: a coordenação não vê a seleção dos polos", async () => {
    api.get.mockImplementation(routeGets({ admin: false, approver: false, coordination: true }));
    mount();
    await waitFor(() => expect(screen.getByTestId("polo-cards")).toBeTruthy());
    expect(screen.queryByTestId("month-polos")).toBeNull();
    expect(screen.queryByRole("tab", { name: /Polos e números/ })).toBeNull();
  });

  it("os cartões mostram o resumo de cada polo e escolher outro polo recarrega o mês dele", async () => {
    const two = { ...summaryOf, polos: [...summaryOf.polos, { ...summaryOf.polos[0], id: 2, name: "Polo Dois", sends: { total: 4, delivered: 3, sent: 0, failed: 1, queued: 0 } }] };
    const twoPolos = { polos: [{ id: 1, name: "Polo Exemplo", code: "PX" }, { id: 2, name: "Polo Dois", code: "P2" }], me: { admin: false, approver: false, coordination: true }, batches: [] };
    api.get.mockImplementation((url) => (/\/summary$/.test(url) ? Promise.resolve({ data: two }) : url === "/billets" ? Promise.resolve({ data: twoPolos }) : routeGets({ admin: false, approver: false, coordination: true })(url)));
    mount();
    await waitFor(() => expect(screen.getByText("Polo Dois")).toBeTruthy());
    expect(screen.getByText("1 com falha")).toBeTruthy();
    fireEvent.click(screen.getByRole("listitem", { name: "Abrir a relação de Polo Dois" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith(expect.stringMatching(/\/billets\/cycles\/[0-9-]+\/2$/)));
  });

  it("o administrador que não é aprovador não aprova; o aprovador aprova o lote aberto pelo link", async () => {
    api.get.mockImplementation(routeGets({ admin: true, approver: false, coordination: false }));
    mount("/boletos?lote=5");
    await waitFor(() => expect(screen.getByText(/Lote 5: Mensalidade de fevereiro de 2027/)).toBeTruthy());
    expect(screen.queryByText("Aprovar")).toBeNull();
    cleanup();

    api.get.mockImplementation(routeGets({ admin: false, approver: true, coordination: false }));
    api.post.mockResolvedValue({ data: { ok: true } });
    mount("/boletos?lote=5");
    await waitFor(() => expect(screen.getByText("Aprovar")).toBeTruthy());
    fireEvent.click(screen.getByText("Aprovar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billets/batches/5/decision", { approve: true }));
  });

  it("recusar pede o motivo e o envia", async () => {
    api.get.mockImplementation(routeGets({ admin: false, approver: true, coordination: false }));
    api.post.mockResolvedValue({ data: { ok: true } });
    mount("/boletos?lote=5");
    await waitFor(() => expect(screen.getByText("Recusar")).toBeTruthy());
    fireEvent.click(screen.getByText("Recusar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billets/batches/5/decision", { approve: false, note: "motivo do teste" }));
  });
});

describe("Configurações > Boletos dos alunos", () => {
  it("o código do polo no SIAA aceita só números e é salvo", async () => {
    api.get.mockResolvedValue({ data: settings });
    api.put.mockResolvedValue({ data: { ...settings, polos: [{ id: 1, name: "Polo Exemplo", siaaCode: "1893" }] } });
    render(<BilletSettings />);
    await waitFor(() => expect(screen.getByLabelText("Polo Exemplo")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Polo Exemplo"), { target: { value: "18a93" } });
    expect(screen.getByLabelText("Polo Exemplo").value).toBe("1893");
    fireEvent.click(screen.getAllByText("Salvar")[0]);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/billet-settings/polo-codes", { codes: { 1: "1893" } }));
  });

  const settings = {
    switches: { billets_enabled: false, billets_templates_enabled: false, finance_consent_in_form: false, billets_qr_fallback: false },
    activeStatuses: ["matriculado"], parseRules: { rgm: "a", amount: "b", due: "c" }, defaultParseRules: { rgm: "a", amount: "b", due: "c" },
    templates: {}, templateKinds: { mensal: { suggested: "boleto_mensalidade_v1", header: "DOCUMENT", params: 5 } }, templateDrafts: {},
    approvers: 1, iAmApprover: false, financeTerm: { version: "rascunho-1", text: "Texto do rascunho do termo de aceite.", draft: true },
    currentStudentsWithoutOptIn: 12, currentStudentsDoc: "contrato de matrícula", defaultActiveStatuses: ["0"],
    polos: [{ id: 1, name: "Polo Exemplo", siaaCode: "" }],
  };

  it("ESP-024 1b: liga as ações de pagamento dos boletos com confirmação (desligadas por padrão)", async () => {
    const { confirmDialog } = await import("../components/ConfirmDialog");
    api.get.mockResolvedValue({ data: { ...settings, pdfRetentionDays: 7 } });
    api.put.mockResolvedValue({ data: { ...settings, pdfRetentionDays: 7, switches: { ...settings.switches, billets_payment_check_enabled: true } } });
    render(<BilletSettings />);
    fireEvent.click(await screen.findByLabelText("Ações de pagamento desligadas"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/billet-settings", { switches: { billets_payment_check_enabled: true } }));
    expect(confirmDialog).toHaveBeenCalled();
    await screen.findByLabelText("Ações de pagamento ligadas");
  });

  it("G-02: baixar a guarda do PDF avisa na tela e pede confirmação antes de salvar; subir não pede", async () => {
    const { confirmDialog } = await import("../components/ConfirmDialog");
    api.get.mockResolvedValue({ data: { ...settings, pdfRetentionDays: 14 } });
    api.put.mockResolvedValueOnce({ data: { ...settings, pdfRetentionDays: 20 } }).mockResolvedValue({ data: { ...settings, pdfRetentionDays: 7 } });
    render(<BilletSettings />);
    const field = await waitFor(() => screen.getByDisplayValue("14"));
    const saveButton = () => screen.getAllByText("Salvar").map((n) => n.closest("button")).filter((b) => !b.disabled);
    expect(screen.queryByText(/Prazo menor que o atual/)).toBeNull();
    fireEvent.change(field, { target: { value: "20" } });
    expect(screen.queryByText(/Prazo menor que o atual/)).toBeNull();
    fireEvent.click(saveButton()[0]);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/billet-settings", { pdfRetentionDays: 20 }));
    expect(confirmDialog).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByDisplayValue("20")).toBeTruthy());
    api.put.mockClear();
    fireEvent.change(field, { target: { value: "7" } });
    expect(screen.getByText(/Prazo menor que o atual \(20 dias\)/)).toBeTruthy();
    confirmDialog.mockResolvedValueOnce(false);
    fireEvent.click(saveButton()[0]);
    await waitFor(() => expect(confirmDialog).toHaveBeenCalledTimes(1));
    expect(api.put).not.toHaveBeenCalled();
    fireEvent.click(saveButton()[0]);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/billet-settings", { pdfRetentionDays: 7 }));
    expect(confirmDialog).toHaveBeenCalledTimes(2);
  });

  it("o termo em rascunho não pode ir para a ficha", async () => {
    api.get.mockResolvedValue({ data: settings });
    render(<BilletSettings />);
    await waitFor(() => expect(screen.getByText("Não aparece na ficha")).toBeTruthy());
    const box = screen.getByText("Não aparece na ficha").closest("label").querySelector("input");
    expect(box.disabled).toBe(true);
  });

  it("opt-in dos alunos atuais: conta primeiro, confirma com o número visto e o documento “contrato de matrícula”", async () => {
    api.get.mockResolvedValue({ data: settings });
    api.post.mockImplementation((url, body) => Promise.resolve({ data: body.confirm ? { registered: 12 } : { count: 12 } }));
    render(<BilletSettings />);
    await waitFor(() => expect(screen.getByText("Registrar opt-in pela matrícula")).toBeTruthy());
    expect(screen.getByDisplayValue("contrato de matrícula")).toBeTruthy();
    fireEvent.click(screen.getByText("Registrar opt-in pela matrícula"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billet-settings/current-students-opt-in", { confirm: true, expected: 12, docRef: "contrato de matrícula" }));
    expect(api.post.mock.calls[0]).toEqual(["/billet-settings/current-students-opt-in", { confirm: false }]);
  });
});

describe("tela Boletos para quem não lê", () => {
  it("403: aviso na página, sem erro", async () => {
    const toastError = (await import("../errors/toastError")).default;
    api.get.mockRejectedValue({ response: { status: 403, data: {} } });
    mount();
    await waitFor(() => expect(screen.getByText("Os boletos são da administração.")).toBeTruthy());
    expect(toastError).not.toHaveBeenCalled();
  });
});
