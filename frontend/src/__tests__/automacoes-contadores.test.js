import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ReactFlowProvider } from "react-flow-renderer";

import { lastErrorText, nodeTypes } from "../pages/Chatbot/nodes";

// A1: contadores por bloco e saída "se der erro" (dados fictícios)
afterEach(() => cleanup());
const node = (type, data) => {
  const C = nodeTypes[type];
  return render(<ReactFlowProvider><C id="n1" data={data} selected={false} /></ReactFlowProvider>);
};

describe("contadores do bloco", () => {
  it("mostra sucessos, alertas e erros com número e o último erro por código, sem texto livre", () => {
    node("message", { text: "Olá", __outcome: { ok: 12, warn: 2, error: 1, lastError: { code: "ERR_SEND_FAILED", status: 400, at: "2026-12-07T10:05:00" } }, __errorExit: true });
    const group = screen.getByRole("group", { name: "12 sucesso(s), 2 alerta(s), 1 erro(s)" });
    expect(group.textContent).toMatch("12");
    expect(screen.getByText(/Último erro/).textContent).toMatch("O canal não aceitou a mensagem (HTTP 400) · 07/12 10:05");
    expect(screen.getByText("Se der erro")).toBeTruthy();
    expect(screen.getByText("Seguiu")).toBeTruthy();
  });

  it("sem a chave (sem contadores e sem saída de erro) o bloco é o de sempre", () => {
    node("message", { text: "Olá" });
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.queryByText("Se der erro")).toBeNull();
  });

  it("um código fora da lista vira \"Erro sem detalhe\"", () => {
    expect(lastErrorText({ code: "token secreto 123" })).toBe("Erro sem detalhe");
    expect(lastErrorText({ code: "ERR_API_UNREACHABLE", status: null })).toBe("A API não respondeu");
    expect(lastErrorText(null)).toBe("");
  });

  it("o agente de IA ganha só a saída de erro", () => {
    node("ai", { __errorExit: true, __outcome: { ok: 0, warn: 0, error: 0, lastError: null } });
    expect(screen.getByText("Se der erro")).toBeTruthy();
    expect(screen.queryByText(/Último erro/)).toBeNull();
  });
});
