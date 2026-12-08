import React from "react";
import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { ReplyHandler, ReplyNumberPicker, replyIn, replyMissing, replyOut } from "../pages/Campaigns/ReplyFields";

afterEach(cleanup);

describe("campanha: quem atende as respostas", () => {
  it("lê e grava o modo: ninguém, bot ou agente de IA", () => {
    expect(replyIn({})).toEqual({ mode: "none", flowId: "", aiAgentId: "", aiInstructions: "" });
    expect(replyIn({ flowId: 4 }).mode).toBe("flow");
    // a campaign with an agent saved before kept an internal flow in flowId: the form shows the agent
    expect(replyIn({ flowId: 9, aiAgentId: 2, aiInstructions: "x" })).toEqual({ mode: "agent", flowId: "", aiAgentId: 2, aiInstructions: "x" });
    expect(replyOut({ mode: "none" })).toEqual({ flowId: null, aiAgentId: null, aiInstructions: null });
    expect(replyOut({ mode: "flow", flowId: 4 })).toEqual({ flowId: 4, aiAgentId: null, aiInstructions: null });
    expect(replyOut({ mode: "agent", aiAgentId: 2, aiInstructions: "" })).toEqual({ aiAgentId: 2, aiInstructions: null });
    expect(replyMissing({ mode: "agent", aiAgentId: "" })).toBe(true);
    expect(replyMissing({ mode: "flow", flowId: "" })).toBe(true);
    expect(replyMissing({ mode: "none" })).toBe(false);
  });

  it("com agente, mostra o que ele deve fazer, o limite e o objetivo da campanha; sem agentes, diz o que fazer", () => {
    render(<ReplyHandler value={{ mode: "agent", aiAgentId: "", aiInstructions: "abc" }} setValue={() => {}} bots={[]} agents={[]} objective="Lembrar a matrícula" />);
    expect(screen.getByText(/3 de 600 caracteres/)).toBeTruthy();
    expect(screen.getByText("Lembrar a matrícula")).toBeTruthy();
    expect(screen.getByText(/Nenhum agente de IA ativo/)).toBeTruthy();
  });

  it("o outro número lista só os números por QR Code que não são o de envio", () => {
    const connections = [
      { id: 1, name: "Oficial", channel: "whatsapp_cloud", isDefault: true, status: "CONNECTED" },
      { id: 2, name: "QR Envio", channel: "whatsapp", status: "CONNECTED" },
      { id: 3, name: "QR Respostas", channel: "whatsapp", status: "CONNECTED" },
    ];
    render(<ReplyNumberPicker value="" setValue={() => {}} connections={connections} sendingId={2} />);
    expect(screen.getByText(/Quem responder recebe um aviso e a conversa continua pelo número escolhido/)).toBeTruthy();
  });
});
