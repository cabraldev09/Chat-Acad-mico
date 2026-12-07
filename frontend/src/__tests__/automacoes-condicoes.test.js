import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: [] })), post: vi.fn(), put: vi.fn() } }));
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Inspector from "../pages/Chatbot/Inspector";

// A3: condições da conversa e do lead no bloco Condição (dados fictícios)
afterEach(() => cleanup());
const lists = { stages: [], tags: [], queues: [{ id: 4, name: "Fila Fictícia" }], users: [], polos: [], agents: [], flows: [], funnel: {}, institutions: [] };
const node = { id: "c1", type: "condition", data: { rules: [{ id: "r1", label: "Regra", all: [{ field: "tag", op: "contains", value: "" }] }] } };
const mount = (uiV2, update = vi.fn()) => {
  render(
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user: { id: 1, profile: "admin", role: "admin" } }}>
        <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}>
          <Inspector node={node} update={update} remove={vi.fn()} lists={lists} nodes={[node]} flowId={1} kind="flow" />
        </CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  );
  return update;
};
const openFieldList = () => { fireEvent.mouseDown(screen.getByLabelText("Quando")); return screen.getByRole("listbox"); };

describe("A3: condições novas atrás da chave", () => {
  it("com a chave: janela de 24 h, atendente, situação, fila e responsável; escolher preenche um valor fixo", () => {
    const update = mount({ automacoes: true });
    const list = openFieldList();
    for (const label of ["Janela de 24 h da conversa (API oficial)", "A conversa tem atendente", "Situação da conversa", "Fila da conversa", "O lead tem responsável"]) {
      expect(within(list).getByText(label)).toBeTruthy();
    }
    fireEvent.click(within(list).getByText("Janela de 24 h da conversa (API oficial)"));
    const changed = update.mock.calls.slice(-1)[0];
    expect(JSON.stringify(changed)).toMatch(/"field":"ticket.window","op":"eq","value":"open"/);
  });

  it("sem a chave: a lista de sempre", () => {
    mount({ automacoes: false });
    const list = openFieldList();
    expect(within(list).queryByText("Janela de 24 h da conversa (API oficial)")).toBeNull();
    expect(within(list).getByText("Horário de atendimento")).toBeTruthy();
  });
});
