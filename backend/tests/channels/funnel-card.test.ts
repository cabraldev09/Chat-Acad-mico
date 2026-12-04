import { describe, expect, it } from "vitest";

import { cleanCard, cardOf, cleanFilters, cleanQueues, DEFAULT_CARD, staleSql } from "../../src/services/CrmServices/Stale";

describe("the card of a funnel", () => {
  it("keeps up to 4 known pieces and the three switches, nothing else", () => {
    expect(cleanCard({ fields: ["course", "proposal", "course"], photo: 1, extra: "x" })).toEqual({ fields: ["course", "proposal"], photo: true, channel: false, lastMessage: false });
    expect(cleanCard(null)).toBeNull();
  });
  it("refuses an unknown piece or more than 4", () => {
    expect(() => cleanCard({ fields: ["course", "cpf"] })).toThrow();
    expect(() => cleanCard({ fields: ["course", "source", "tags", "temperature", "city"] })).toThrow();
    expect(() => cleanCard("course")).toThrow();
  });
  it("a funnel with no card, or a broken one, shows the card of before", () => {
    expect(cardOf(null)).toEqual(DEFAULT_CARD);
    expect(cardOf({ fields: ["bogus"] })).toEqual(DEFAULT_CARD);
  });
});

describe("the saved queues", () => {
  it("keep only the known filters, each in its own shape", () => {
    expect(cleanFilters({ stale: "1", nextStep: "none", ownerId: "drop table", temperature: "boiling", from: "2026-12-01", cpf: "123" }))
      .toEqual({ stale: "1", nextStep: "none", from: "2026-12-01" });
  });
  it("need a name and a filter, are cut to the limit and get a short unique id", () => {
    const list = cleanQueues([
      { id: "a", name: "  Minha   fila ", filters: { stale: "1" }, pinned: true },
      { id: "a", name: "Outra", filters: { formPending: "1" } },
      { name: "", filters: { stale: "1" } },
      { name: "Vazia", filters: {} },
      { name: "Terceira", filters: { proposal: "viewed_no_reply" } }
    ], 2);
    expect(list.map(q => q.name)).toEqual(["Minha fila", "Outra"]);
    expect(list[0].pinned).toBe(true);
    expect(list[1].id).not.toBe("a");
  });
});

describe("the lead that cools down", () => {
  it("counts the days of the column (3 when empty, never with 0) and spares a lead with a task ahead", () => {
    const sql = staleSql("l", "s");
    expect(sql).toContain("COALESCE(s.staleDays, 3) > 0");
    expect(sql).toContain("st.dueAt >= NOW()");
  });
});
