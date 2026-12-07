import { beforeEach, describe, expect, it, vi } from "vitest";

const count = vi.fn();
const billetsOn = vi.fn();
vi.mock("../../src/models/Polo", () => ({ default: { count: (...a: any[]) => count(...a) } }));
vi.mock("../../src/services/BilletServices/Settings", () => ({ billetsOn: () => billetsOn() }));

import { missingSiaaCodes, newSiaaCode } from "../../src/services/PoloServices/SiaaCodes";

describe("código SIAA dos polos", () => {
  beforeEach(() => { count.mockReset(); billetsOn.mockReset(); });

  it("é opcional no cadastro", async () => {
    for (const v of [undefined, null, "", "   "]) expect(await newSiaaCode(v)).toBeNull();
    expect(count).not.toHaveBeenCalled();
  });

  it("só dígitos, de 1 a 10", async () => {
    for (const v of ["18a3", "12345678901", "-1", "1.5"]) await expect(newSiaaCode(v)).rejects.toMatchObject({ message: "ERR_BILLET_POLO_CODE", statusCode: 400 });
    count.mockResolvedValue(0);
    expect(await newSiaaCode(" 1893 ")).toBe("1893");
  });

  it("nunca repetido", async () => {
    count.mockResolvedValue(1);
    await expect(newSiaaCode("1893")).rejects.toMatchObject({ message: "ERR_BILLET_POLO_CODE_TAKEN", statusCode: 409 });
  });

  it("pendência só com a área de boletos ligada", async () => {
    billetsOn.mockResolvedValue(false);
    expect(await missingSiaaCodes()).toBe(0);
    expect(count).not.toHaveBeenCalled();
    billetsOn.mockResolvedValue(true);
    count.mockResolvedValue(2);
    expect(await missingSiaaCodes()).toBe(2);
  });
});
