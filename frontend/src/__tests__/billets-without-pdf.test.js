import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));

import api from "../services/api";
import WithoutPdf from "../pages/Billets/WithoutPdf";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// ESP-024 PR 10 (example data only)
const data = { month: "2027-03", poloId: 1, count: 3, withoutRgm: 1, students: [
  { id: 1, rgm: "9000001", name: "Aluno Teste 01", state: "sem_pdf" },
  { id: 2, rgm: "9000002", name: "Aluno Teste 02", state: "conferir" },
  { id: 3, rgm: null, name: "Aluno Teste 03", state: "sem_pdf" },
] };

describe("RGMs ativos sem PDF", () => {
  it("lista o RGM, o nome e a situação; o administrador exporta, e a lista diz quem fica fora da planilha", async () => {
    api.get.mockImplementation((url) => (url.endsWith(".csv") ? Promise.resolve({ data: "RGM" }) : Promise.resolve({ data })));
    globalThis.URL.createObjectURL = vi.fn(() => "blob:x"); globalThis.URL.revokeObjectURL = vi.fn();
    render(<WithoutPdf month="2027-03" poloId={1} admin />);
    await screen.findByText("RGMs ativos sem PDF (3)");
    expect(screen.getByText(/9000001 · Aluno Teste 01 · sem PDF/)).toBeTruthy();
    expect(screen.getByText(/9000002 · Aluno Teste 02 · PDF para conferir/)).toBeTruthy();
    expect(screen.getByText(/sem RGM · Aluno Teste 03/)).toBeTruthy();
    expect(screen.getByText(/1 aluno\(s\) sem RGM não entram na planilha/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Exportar os RGMs" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/billets/cycles/2027-03/1/without-pdf.csv", { responseType: "blob" }));
  });

  it("quem só lê não vê o botão de exportar (S-10)", async () => {
    api.get.mockResolvedValue({ data });
    render(<WithoutPdf month="2027-03" poloId={1} admin={false} />);
    await screen.findByText("RGMs ativos sem PDF (3)");
    expect(screen.queryByRole("button", { name: "Exportar os RGMs" })).toBeNull();
  });

  it("sem ninguém na lista, diz que todos têm o PDF; falha mostra o aviso e tenta de novo", async () => {
    api.get.mockResolvedValueOnce({ data: { ...data, count: 0, withoutRgm: 0, students: [] } });
    render(<WithoutPdf month="2027-03" poloId={1} admin />);
    await screen.findByText("Todos os alunos ativos têm o PDF.");
    expect(screen.queryByRole("button", { name: "Exportar os RGMs" })).toBeNull();
    cleanup();
    api.get.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce({ data });
    render(<WithoutPdf month="2027-03" poloId={1} admin />);
    await screen.findByText(/Não foi possível carregar a lista de RGMs sem PDF/);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await screen.findByText("RGMs ativos sem PDF (3)");
  });
});
