import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// Custo por matrícula: o filtro "Universidade" (dados fictícios)
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn() }));
const list = vi.hoisted(() => ({ universities: [] }));
vi.mock("../hooks/useUniversities", () => ({ useUniversities: () => list.universities }));

import api from "../services/api";
import CostPerEnrollment from "../pages/CRM/CostPerEnrollment";

const row = { key: "total", name: "Total", leads: 0, enrollments: 0, conversion: null, adSpend: 0, costPerLead: null, costPerEnrollment: null, systemCost: 0, totalCost: 0, totalCostPerEnrollment: null };
const cost = { from: "2026-12-01", to: "2026-12-07", fromMonth: "2026-12", toMonth: "2026-12", channels: [], total: row, byPolo: [], byChannel: [], byCampaign: [], whatsapp: null };
beforeEach(() => {
  api.get.mockImplementation((url) => {
    if (url === "/polos") return Promise.resolve({ data: [] });
    if (url === "/marketing/spend") return Promise.resolve({ data: [] });
    return Promise.resolve({ data: cost });
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const costCalls = () => api.get.mock.calls.filter(([u]) => u === "/marketing/cost-per-enrollment").map(([, o]) => o.params);

describe("custo por matrícula por universidade", () => {
  it("com duas universidades, escolher uma pede o custo e os gastos só dela", async () => {
    list.universities = [{ id: 1, name: "Universidade Um", active: true }, { id: 2, name: "Universidade Dois", shortName: "UD", active: true }];
    render(<CostPerEnrollment from="2026-12-01" to="2026-12-07" />);
    const select = await screen.findByLabelText("Universidade");
    expect(costCalls()[0]).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    fireEvent.change(select, { target: { value: "2" } });
    await waitFor(() => expect(costCalls().pop()).toEqual({ from: "2026-12-01", to: "2026-12-07", institutionId: 2 }));
    const spendCalls = api.get.mock.calls.filter(([u]) => u === "/marketing/spend").map(([, o]) => o.params);
    expect(spendCalls.pop()).toEqual({ from: "2026-12-01", to: "2026-12-07", institutionId: 2 });
  });

  it("com uma universidade só, não há o que escolher", async () => {
    list.universities = [{ id: 1, name: "Universidade Um", active: true }];
    render(<CostPerEnrollment from="2026-12-01" to="2026-12-07" />);
    await waitFor(() => expect(costCalls().length).toBeGreaterThan(0));
    expect(screen.queryByLabelText("Universidade")).toBeNull();
  });
});
