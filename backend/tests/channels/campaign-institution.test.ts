import { describe, expect, it } from "vitest";

import { withInstitution } from "../../src/services/CampaignServices/InstitutionOf";

describe("universidade na lista de campanhas", () => {
  it("campanha com universidade gravada mantém a dela", () => {
    expect(withInstitution({ id: 1, institutionId: 3 }, 2)).toEqual({ id: 1, institutionId: 3 });
  });

  it("campanha antiga, sem universidade, vem com a do histórico (a mesma regra de duplicar a campanha)", () => {
    expect(withInstitution({ id: 2, institutionId: null }, 2)).toEqual({ id: 2, institutionId: 2 });
    expect(withInstitution({ id: 3 }, 2)).toEqual({ id: 3, institutionId: 2 });
  });

  it("sem universidade nenhuma cadastrada, continua sem universidade (nunca 0 nem texto)", () => {
    expect(withInstitution({ id: 4, institutionId: null }, null).institutionId).toBeNull();
  });
});
