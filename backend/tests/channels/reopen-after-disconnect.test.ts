import { describe, expect, it, vi } from "vitest";

import { reopenIfWanted, stillWanted } from "../../src/providers/WhatsApp/reopen";

// a nova tentativa do número por QR Code que já estava esperando quando a pessoa tocou em Desconectar
describe("nova tentativa respeita o desligamento de propósito", () => {
  it("abre o número que continua querido; não abre o desligado durante a espera nem o excluído", async () => {
    const open = vi.fn();
    await reopenIfWanted(async () => ({ id: 1, disconnectedAt: null }), open);
    expect(open).toHaveBeenCalledWith({ id: 1, disconnectedAt: null });
    open.mockClear();
    await reopenIfWanted(async () => ({ id: 1, disconnectedAt: new Date() }), open);
    await reopenIfWanted(async () => null, open);
    expect(open).not.toHaveBeenCalled();
    expect(stillWanted({ disconnectedAt: new Date() })).toBe(false);
  });
});
