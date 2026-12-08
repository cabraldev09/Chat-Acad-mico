import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(async () => true), noticeDialog: vi.fn(async () => true), formDialog: vi.fn() }));
import api from "../services/api";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import { RunFlowDialog, canRunFlow } from "../components/RunFlowDialog";
import { LostDialog } from "../pages/CRM/LeadDrawer";
import Inspector from "../pages/Chatbot/Inspector";
import { HookAddress } from "../pages/Chatbot/StartTrigger";
import { CustomFieldInput, RequiredTasksField, requiredTasksText } from "../pages/CRM/CustomFields";
import { missingTasksText, putStage } from "../pages/CRM/moveStage";
import { noticeDialog } from "../components/ConfirmDialog";
import { summaryOf } from "../pages/Chatbot/nodes";

// Rodar automação, webhook, espera até data e hora, motivo de perda com justificativa, etapa que exige tarefa e campo moeda (dados fictícios)
afterEach(() => cleanup());
beforeEach(() => { api.get.mockReset(); api.post.mockReset(); api.put.mockReset(); });
const theme = createAppTheme("light");
const wrap = (ui, user = { id: 1, profile: "admin", role: "admin" }) => render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user }}>
      <CompanyContext.Provider value={{ company: { uiV2: {} }, loaded: true, reload: () => Promise.resolve() }}>{ui}</CompanyContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
);

describe("Rodar automação", () => {
  it("lista as publicadas, busca e roda na conversa", async () => {
    api.get.mockResolvedValue({ data: [{ id: 5, name: "Boas-vindas" }, { id: 6, name: "Lembrete da prova" }] });
    api.post.mockResolvedValue({ data: { ticketId: 11 } });
    const onClose = vi.fn();
    wrap(<RunFlowDialog open ticketId={11} onClose={onClose} />);
    expect(screen.getByLabelText("Carregando as automações")).toBeTruthy();
    await screen.findByText("Boas-vindas");
    fireEvent.change(screen.getByLabelText("Buscar automação"), { target: { value: "lembrete" } });
    expect(screen.queryByText("Boas-vindas")).toBeNull();
    const run = screen.getByRole("button", { name: "Rodar" });
    expect(run.disabled).toBe(true);
    fireEvent.click(screen.getByRole("option", { name: "Lembrete da prova" }));
    fireEvent.click(run);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/6/run", { ticketId: 11 }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("no lead manda o lead; vazio e erro têm aviso", async () => {
    api.get.mockResolvedValueOnce({ data: [] });
    wrap(<RunFlowDialog open leadId={40} onClose={vi.fn()} />);
    await screen.findByText(/Nenhuma automação publicada/);
    cleanup();
    api.get.mockRejectedValueOnce(new Error("x"));
    wrap(<RunFlowDialog open leadId={40} onClose={vi.fn()} />);
    await screen.findByText("Não foi possível carregar as automações.");
  });

  it("só aparece para quem o servidor deixa rodar", () => {
    expect(canRunFlow({ profile: "admin" })).toBe(true);
    expect(canRunFlow({ role: "consultor" })).toBe(true);
    expect(canRunFlow({ role: "tutor" })).toBe(true);
    expect(canRunFlow({ role: "relacionamento" })).toBe(false);
  });
});

describe("motivo de perda com justificativa", () => {
  const pick = (name) => {
    fireEvent.mouseDown(screen.getByLabelText("Motivo"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText(name));
  };
  it("o motivo marcado só confirma com a justificativa", () => {
    const onConfirm = vi.fn();
    wrap(<LostDialog open reasons={["Preço", "Sem resposta"]} notesRequired={["Preço"]} onClose={vi.fn()} onConfirm={onConfirm} />);
    pick("Preço");
    const confirm = screen.getByRole("button", { name: "Marcar como perdido" });
    expect(confirm.disabled).toBe(true);
    expect(screen.getByText("Este motivo pede que você explique o que aconteceu.")).toBeTruthy();
    fireEvent.change(document.getElementById("lost-note"), { target: { value: "Achou caro" } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith("Preço", "Achou caro");
  });
  it("os outros motivos seguem com observação opcional", () => {
    wrap(<LostDialog open reasons={["Preço", "Sem resposta"]} notesRequired={["Preço"]} onClose={vi.fn()} onConfirm={vi.fn()} />);
    pick("Sem resposta");
    expect(screen.getByRole("button", { name: "Marcar como perdido" }).disabled).toBe(false);
  });
});

describe("espera até uma data e hora", () => {
  const node = (data) => ({ id: "w", type: "delay", data });
  const lists = { stages: [], tags: [], queues: [], users: [], polos: [], agents: [], flows: [], funnel: {}, institutions: [] };
  const mount = (data, update = vi.fn()) => { wrap(<Inspector node={node(data)} update={update} remove={vi.fn()} lists={lists} nodes={[node(data)]} flowId={1} kind="flow" />); return update; };
  it("troca para data e hora", () => {
    const update = mount({ seconds: 300, unit: "minutes" });
    fireEvent.mouseDown(screen.getByLabelText("Como esperar"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Até uma data e hora"));
    expect(update).toHaveBeenLastCalledWith("w", { mode: "until", date: "", time: "09:00" });
  });
  it("pede a data e explica o fuso; o cartão mostra a data", () => {
    mount({ mode: "until", date: "", time: "09:00" });
    expect(screen.getByText("Escolha a data.")).toBeTruthy();
    expect(screen.getByText(/no fuso da empresa/)).toBeTruthy();
    expect(screen.getByLabelText("Horário").value).toBe("09:00");
    expect(summaryOf("delay", { mode: "until", date: "2027-03-30", time: "14:00" })).toBe("Espera até 30/03/2027 às 14:00");
  });
});

describe("endereço do webhook", () => {
  it("mostra o endereço recém-gerado e gera outro", async () => {
    api.post.mockResolvedValue({ data: { hookUrl: "https://api.exemplo/public/flow-hooks/novo" } });
    const onNew = vi.fn();
    wrap(<HookAddress trigger={{ id: 3, hook: { ready: true, createdAt: "2026-12-01T12:00:00Z" } }} url="https://api.exemplo/public/flow-hooks/abc" onNew={onNew} />);
    expect(screen.getByText("https://api.exemplo/public/flow-hooks/abc")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Gerar novo endereço" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/automation-triggers/3/hook-token"));
    await waitFor(() => expect(onNew).toHaveBeenCalledWith("https://api.exemplo/public/flow-hooks/novo"));
  });
  it("sem o endereço na tela: explica que só aparece quando é gerado", () => {
    wrap(<HookAddress trigger={{ id: 3, hook: { ready: true, createdAt: "2026-12-01T12:00:00Z" } }} onNew={vi.fn()} />);
    expect(screen.getByText(/só aparece quando é gerado/)).toBeTruthy();
  });
});

describe("etapa que exige tarefa concluída", () => {
  const Holder = () => {
    const [v, setV] = useState(["ligar"]);
    return <><RequiredTasksField value={v} onChange={setV} /><span data-testid="v">{v.join(",")}</span></>;
  };
  it("qualquer tarefa fica sozinha", () => {
    wrap(<Holder />);
    fireEvent.mouseDown(screen.getByLabelText("Exigir tarefa concluída antes de entrar"));
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Qualquer tarefa"));
    expect(screen.getByTestId("v").textContent).toBe("any");
    expect(requiredTasksText(["ligar", "visita"])).toBe("Ligação, Visita");
    expect(requiredTasksText([])).toBe("");
  });
  it("ao mover, diz o que falta e não move", async () => {
    expect(missingTasksText({ labels: ["Ligação"] })).toBe("uma tarefa de Ligação");
    expect(missingTasksText({ labels: ["qualquer tarefa"] })).toBe("uma tarefa");
    expect(missingTasksText({ labels: ["Ligação", "Visita"] })).toBe("uma tarefa de cada tipo: Ligação e Visita");
    api.put.mockRejectedValueOnce({ response: { data: { error: "ERR_STAGE_TASK_REQUIRED", data: { labels: ["Visita"] } } } });
    expect(await putStage(1, { id: 4, name: "Proposta" })).toBe(false);
    expect(noticeDialog).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining("uma tarefa de Visita") }));
  });
});

describe("campo moeda", () => {
  it("mostra em reais e devolve o número", () => {
    const onChange = vi.fn();
    wrap(<CustomFieldInput def={{ code: "mensalidade", name: "Mensalidade", type: "currency" }} value={1234.5} onChange={onChange} />);
    const input = screen.getByLabelText("Mensalidade");
    expect(input.value).toBe("R$ 1.234,50");
    fireEvent.change(input, { target: { value: "99,90" } });
    expect(onChange).toHaveBeenLastCalledWith(99.9);
  });
});
