import { describe, expect, it } from "vitest";
import { summaryOf, tokenOf } from "../../src/services/CrmServices/ReorganizeRules";

describe("the preview of the reorganization of the portfolio", () => {
  const changes = [
    { rule: "nome" as const, leadId: 1, name: "5569", from: "5569", to: "Ana" },
    { rule: "dono" as const, leadId: 2, name: "Bia", from: null, to: 7, toLabel: "Carla" }
  ];
  it("the token is the exact list: any change in it gives another token", () => {
    expect(tokenOf(changes)).toBe(tokenOf([...changes]));
    expect(tokenOf(changes)).not.toBe(tokenOf([{ ...changes[0], to: "Ana Maria" }, changes[1]]));
  });
  it("one line per rule, with its count, even when empty", () => {
    const s = summaryOf(changes);
    expect(s.map(r => r.rule)).toEqual(["primeiro_contato", "ultimo_contato", "dono", "nome"]);
    expect(s.find(r => r.rule === "nome")!.count).toBe(1);
    expect(s.find(r => r.rule === "primeiro_contato")!.count).toBe(0);
  });
});

describe("the token of each rule", () => {
  const changes = [
    { rule: "nome" as const, leadId: 1, name: "5569", from: "5569", to: "Ana" },
    { rule: "dono" as const, leadId: 2, name: "Bia", from: null, to: 7, toLabel: "Carla" }
  ];
  it("a change in one rule does not change the token of the other", async () => {
    const { tokenOfRule } = await import("../../src/services/CrmServices/ReorganizeRules");
    const other = [changes[0], { ...changes[1], to: 8 }];
    expect(tokenOfRule(changes, "nome")).toBe(tokenOfRule(other, "nome"));
    expect(tokenOfRule(changes, "dono")).not.toBe(tokenOfRule(other, "dono"));
  });
  it("the value before is part of the token (a lead that changed meanwhile is another plan)", async () => {
    const { tokenOfRule } = await import("../../src/services/CrmServices/ReorganizeRules");
    expect(tokenOfRule(changes, "nome")).not.toBe(tokenOfRule([{ ...changes[0], from: "outro" }], "nome"));
  });
});
