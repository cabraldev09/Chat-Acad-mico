import { afterEach, describe, expect, it, vi } from "vitest";

import { MEC_DOC } from "../../src/services/CommercialServices/MecDoc";
import { INSTITUTION_DOCS } from "../../src/services/CommercialServices/InstitutionDocs";
import { EXPLAIN_DOCS, NORMS } from "../../src/services/CommercialServices/MecKnowledge";
import { normDocContent } from "../../src/services/CommercialServices/Norms";
import { COMMERCIAL_KB } from "../../src/services/CommercialServices/Template";
import { NEUTRAL_PASSAGES, neutralText } from "../../src/services/CommercialServices/OperationText";
import { companyNow, useCompanyForTests } from "../../src/helpers/Company";

// what a new installation must never read: the brand, the city or the state of the current operation (the same as the journey scans)
const MENTION = /sested|cruzeiro|porto velho|porto_velho|vilhena|rond[oô]nia/i;
const SOURCES = [MEC_DOC, ...INSTITUTION_DOCS, ...EXPLAIN_DOCS, ...COMMERCIAL_KB].map(d => d.content).join("\n");

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("the texts of the rules of the MEC in another installation (QA-R07)", () => {
  it("every passage replaced still exists in the texts of the current operation", () => {
    for (const [from] of NEUTRAL_PASSAGES) expect(SOURCES.includes(from), from.slice(0, 60)).toBe(true);
  });

  it("with the rules on, nothing the commercial agent receives names the brand, polos or state of the current operation", () => {
    // a new installation, with its own company (the name of the institution in the texts is the company's)
    const before = companyNow();
    useCompanyForTests({ name: "Rede Escola Nova", article: "a" }, true);
    const docs = [MEC_DOC, ...INSTITUTION_DOCS, ...EXPLAIN_DOCS, ...COMMERCIAL_KB].map(d => `${d.title} ${neutralText(d.content)}`);
    const norms = NORMS.map(n => normDocContent(n));
    useCompanyForTests(before, true);
    for (const text of [...docs, ...norms]) expect(text.match(MENTION)?.[0] || null, text.slice(0, 80)).toBeNull();
    expect(docs.join(" ")).toContain("Rede Escola Nova");
  });

  it("the neutral text keeps the rule: semipresencial only in the polos released for it", () => {
    const mec = neutralText(MEC_DOC.content);
    expect(mec).toContain("é feita somente nos polos liberados para isso");
    expect(mec).not.toMatch(/\s{2,}\S/);
    expect(neutralText(INSTITUTION_DOCS.map(d => d.content).join("\n"))).toContain("matriculados só nos polos liberados para isso");
  });

  it("a new installation gets the neutral text", async () => {
    vi.stubEnv("COMPANY_PROFILE", "");
    vi.resetModules();
    const { forThisInstallation } = await import("../../src/services/CommercialServices/OperationText");
    expect(forThisInstallation(MEC_DOC.content)).toBe(neutralText(MEC_DOC.content));
    expect(forThisInstallation(MEC_DOC.content)).not.toMatch(MENTION);
  });

  it("the current operation keeps every word", async () => {
    vi.stubEnv("COMPANY_PROFILE", "atual");
    vi.resetModules();
    const { docForThisInstallation } = await import("../../src/services/CommercialServices/OperationText");
    const { MEC_DOC: doc } = await import("../../src/services/CommercialServices/MecDoc");
    expect(docForThisInstallation(doc)).toEqual(doc);
    for (const d of INSTITUTION_DOCS) expect(docForThisInstallation(d).content).toBe(d.content);
  });
});
