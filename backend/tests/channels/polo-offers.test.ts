import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { rows: [] as Array<{ poloId: number; courseId: number; modality: string }> };
vi.mock("../../src/models/PoloCourseOffer", () => ({
  default: { findAll: vi.fn(async (q: any) => state.rows.filter(r => r.poloId === q.where.poloId).map(({ courseId, modality }) => ({ courseId, modality }))) }
}));

import { assertOffered, checkPoloOffer, decideOffer, notOfferedAtPoloText, offerModalityOf, offerWarningText } from "../../src/services/PoloServices/Offers";

beforeEach(() => {
  state.rows = [];
});

describe("o que cada polo pode vender (marco do EAD)", () => {
  it("o formato do curso é lido como ead ou semipresencial", () => {
    expect(offerModalityOf("EAD")).toBe("ead");
    expect(offerModalityOf("EAD Digital")).toBe("ead");
    expect(offerModalityOf("SEMIPRESENCIAL")).toBe("semipresencial");
    expect(offerModalityOf("Semi presencial")).toBe("semipresencial");
    expect(offerModalityOf("Presencial")).toBeNull();
    expect(offerModalityOf(null)).toBeNull();
  });

  it("polo sem nada marcado vende tudo (adesão)", () => {
    expect(decideOffer([], 10, "EAD")).toEqual({ restricted: false, allowed: true, modalities: [] });
  });

  it("polo com cursos marcados: só o curso e o formato marcados", () => {
    const rows = [{ courseId: 10, modality: "ead" }, { courseId: 11, modality: "ead" }, { courseId: 11, modality: "semipresencial" }];
    expect(decideOffer(rows, 10, "EAD")).toEqual({ restricted: true, allowed: true, modalities: ["ead"] });
    expect(decideOffer(rows, 10, "Semipresencial").allowed).toBe(false);
    expect(decideOffer(rows, 11, "Semipresencial").allowed).toBe(true);
    expect(decideOffer(rows, 12, "EAD")).toEqual({ restricted: true, allowed: false, modalities: [] });
    // format unknown (or one outside the table): the course counts when the polo offers it in any format
    expect(decideOffer(rows, 10, null).allowed).toBe(true);
    expect(decideOffer(rows, 12, null).allowed).toBe(false);
    // no course to check: nothing refused
    expect(decideOffer(rows, null, "EAD").allowed).toBe(true);
  });

  it("a consulta lê só as linhas do polo do lead; lead sem polo vende tudo", async () => {
    state.rows = [{ poloId: 1, courseId: 10, modality: "ead" }];
    expect((await checkPoloOffer(1, 10, "EAD")).allowed).toBe(true);
    expect((await checkPoloOffer(1, 20, "EAD")).allowed).toBe(false);
    expect(await checkPoloOffer(2, 20, "EAD")).toEqual({ restricted: false, allowed: true, modalities: [] });
    expect((await checkPoloOffer(null, 20, "EAD")).allowed).toBe(true);
    await expect(assertOffered(1, 20, "EAD")).rejects.toMatchObject({ message: "ERR_POLO_COURSE_NOT_OFFERED", statusCode: 400 });
    await expect(assertOffered(2, 20, "EAD")).resolves.toBeUndefined();
  });

  it("os textos dizem o curso e o polo, sem promessa, e o agente passa ao consultor", () => {
    const agent = notOfferedAtPoloText("Enfermagem", "Ariquemes", "SEMIPRESENCIAL");
    expect(agent).toBe("O curso Enfermagem no formato semipresencial não é oferecido no polo Ariquemes. Vou encaminhar o seu atendimento para o consultor, que vai te mostrar as opções disponíveis. Um momento, por favor.");
    expect(agent).not.toMatch(/R\$|bolsa|garant|\p{Extended_Pictographic}/iu);
    expect(offerWarningText("Direito", "Centro", "EAD")).toMatch(/^O polo Centro não oferece o curso Direito no formato EAD\./);
  });
});
