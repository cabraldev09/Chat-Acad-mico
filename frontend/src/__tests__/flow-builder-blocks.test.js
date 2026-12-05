import React, { useState } from "react";
import { describe, expect, it, afterEach } from "vitest";
import { render as rtlRender, screen, fireEvent, cleanup } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

import { ApiInspector, FieldOpsInspector } from "../pages/Chatbot/Inspector";
import TemplateGallery, { filterTemplates } from "../pages/Chatbot/TemplateGallery";

afterEach(() => cleanup());

const theme = createTheme({ border: { divider: "1px solid #ddd" } });
const wrap = (node) => <ThemeProvider theme={theme}>{node}</ThemeProvider>;
const render = (node) => { const r = rtlRender(wrap(node)); return { ...r, rerender: (n) => r.rerender(wrap(n)) }; };

const Holder = ({ Comp, initial }) => {
  const [d, setD] = useState(initial);
  return (
    <>
      <Comp d={d} set={(patch) => setD((x) => ({ ...x, ...patch }))} />
      <pre data-testid="data">{JSON.stringify(d)}</pre>
    </>
  );
};
const data = () => JSON.parse(screen.getByTestId("data").textContent);

describe("bloco Requisição de API", () => {
  it("valor do cabeçalho fica escondido e o corpo some no GET", () => {
    render(<Holder Comp={ApiInspector} initial={{ method: "POST", url: "https://x.com", headers: [{ name: "Authorization", value: "••••o123" }], map: [] }} />);
    expect(screen.getByLabelText("Valor").getAttribute("type")).toBe("password");
    expect(screen.getByLabelText(/Corpo em JSON/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "X Api!Key" } });
    expect(data().headers[0].name).toBe("XApiKey");
  });

  it("adiciona um valor da resposta e limpa o nome do campo", () => {
    render(<Holder Comp={ApiInspector} initial={{ method: "GET", url: "https://x.com", headers: [], map: [] }} />);
    expect(screen.queryByLabelText(/Corpo em JSON/)).toBeNull();
    fireEvent.click(screen.getByText("Adicionar valor"));
    fireEvent.change(screen.getByLabelText("Guardar em"), { target: { value: "situação atual" } });
    expect(data().map[0].field).toBe("situaoatual");
  });
});

describe("bloco Atualizar campo", () => {
  it("limpar não pede valor; somar pede um número", () => {
    render(<Holder Comp={FieldOpsInspector} initial={{ ops: [{ field: "a", action: "clear", value: "" }, { field: "b", action: "add", value: "1" }] }} />);
    expect(screen.queryAllByLabelText("Valor").length).toBe(0);
    expect(screen.getByLabelText("Número a somar")).toBeTruthy();
  });
});

const list = [
  { key: "a", name: "Boas-vindas", group: "Captação", description: "Cumprimenta" },
  { key: "b", name: "Comentário no post", group: "Instagram", description: "Pergunta o curso" },
  { key: "c", name: "Fora do horário", group: "Atendimento", description: "Avisa o expediente" },
];

describe("galeria de modelos", () => {
  it("filtra por grupo e por palavras, sem acento", () => {
    expect(filterTemplates(list, "Instagram", "").map((t) => t.key)).toEqual(["b"]);
    expect(filterTemplates(list, "", "horario").map((t) => t.key)).toEqual(["c"]);
    expect(filterTemplates(list, "", "").map((t) => t.key)).toEqual(["a", "c", "b"]);
  });

  it("trata carregando, erro e vazio, e escolhe ao clicar", () => {
    let picked;
    const { rerender } = render(<TemplateGallery templates={null} value="" onChange={() => undefined} />);
    expect(screen.getByText(/Carregando modelos/)).toBeTruthy();
    rerender(<TemplateGallery templates={null} failed value="" onChange={() => undefined} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    rerender(<TemplateGallery templates={list} value="a" onChange={(k) => { picked = k; }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("radio", { name: /Comentário no post/ }));
    expect(picked).toBe("b");
    fireEvent.change(screen.getByLabelText("Buscar modelo"), { target: { value: "nada disso" } });
    expect(screen.getByText("Nenhum modelo encontrado.")).toBeTruthy();
  });
});
