import { beforeEach, describe, expect, it, vi } from "vitest";

// "Pausar recebimento de leads" (Configurações → Usuários): quem está pausado (User.acceptsNewTickets = false) sai do rodízio dos leads
// novos (LeadCore.pickOwner), como já saía do rodízio das conversas (AssignmentPolicy, QueueOwner).
const state = vi.hoisted(() => ({
  settings: {} as Record<string, string>,
  users: [] as Array<{ id: number; acceptsNewTickets?: boolean }>,
  withNumber: [] as number[]
}));

vi.mock("../../src/database", () => ({
  default: { query: vi.fn(async () => state.withNumber.map(ownerId => ({ ownerId }))), getDialect: () => "postgres" }
}));
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: async (k: string, d: string) => (k in state.settings ? state.settings[k] : d),
  setSetting: vi.fn(async (k: string, v: string) => { state.settings[k] = v; })
}));
vi.mock("../../src/helpers/LeadQueue", () => ({ isQueueMode: async () => false }));
vi.mock("../../src/models/User", () => ({ default: { findAll: async () => state.users } }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: vi.fn() }) }));

import { pickOwner } from "../../src/services/CrmServices/LeadCore";

beforeEach(() => {
  state.settings = {};
  state.users = [];
  state.withNumber = [];
});

describe("rodízio dos leads novos", () => {
  it("quem está pausado não recebe lead novo", async () => {
    state.users = [{ id: 1, acceptsNewTickets: false }, { id: 2, acceptsNewTickets: true }, { id: 3, acceptsNewTickets: true }];
    expect(await pickOwner()).toBe(2);
    expect(await pickOwner()).toBe(3);
    // a volta pula o pausado
    expect(await pickOwner()).toBe(2);
  });
  it("com todo mundo pausado, o lead fica sem dono (a gestão distribui)", async () => {
    state.users = [{ id: 1, acceptsNewTickets: false }, { id: 2, acceptsNewTickets: false }];
    expect(await pickOwner()).toBeNull();
  });
  it("o pausado também sai quando o rodízio prefere quem tem número", async () => {
    state.users = [{ id: 1, acceptsNewTickets: false }, { id: 2, acceptsNewTickets: true }];
    state.withNumber = [1];
    // o único com número está pausado: o lead vai para quem está disponível
    expect(await pickOwner()).toBe(2);
  });
  it("sem a informação (cadastro antigo) conta como disponível", async () => {
    state.users = [{ id: 4 }];
    expect(await pickOwner()).toBe(4);
  });
});
