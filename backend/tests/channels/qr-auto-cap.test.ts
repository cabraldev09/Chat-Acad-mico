import { describe, expect, it } from "vitest";

import { autoCapState, parseAutoCap, QR_AUTO_DAILY_CAP_DEFAULT } from "../../src/services/SafetyServices/SendGuard";
import { FINANCIAL_KEYS, OPERATION_DEFAULTS, validateOperationSetting } from "../../src/helpers/OperationSettings";
import { statementTimeoutMs } from "../../src/config/statementTimeout";

describe("teto diário de envios automáticos por número QR", () => {
  it("libera abaixo de 80%, avisa a partir de 80% e recusa no teto", () => {
    // sent = automáticas de hoje ANTES desta
    expect(autoCapState(0, 10)).toBe("ok");
    expect(autoCapState(6, 10)).toBe("ok");
    expect(autoCapState(7, 10)).toBe("warn"); // esta é a 8ª: 80%
    expect(autoCapState(9, 10)).toBe("warn"); // a 10ª ainda sai
    expect(autoCapState(10, 10)).toBe("block");
    expect(autoCapState(250, 10)).toBe("block");
  });

  it("teto 0 (ou inválido) é sem limite", () => {
    expect(autoCapState(100000, 0)).toBe("ok");
    expect(autoCapState(5, NaN)).toBe("ok");
  });

  it("teto pequeno: 80% arredonda para cima", () => {
    expect(autoCapState(0, 1)).toBe("warn");
    expect(autoCapState(1, 1)).toBe("block");
    expect(autoCapState(0, 2)).toBe("ok");
    expect(autoCapState(1, 2)).toBe("warn");
    expect(autoCapState(2, 2)).toBe("block");
  });

  it("lê a configuração: vazio ou inválido usa o padrão, 0 desliga", () => {
    expect(parseAutoCap(undefined)).toBe(QR_AUTO_DAILY_CAP_DEFAULT);
    expect(parseAutoCap("")).toBe(QR_AUTO_DAILY_CAP_DEFAULT);
    expect(parseAutoCap("abc")).toBe(QR_AUTO_DAILY_CAP_DEFAULT);
    expect(parseAutoCap("-5")).toBe(QR_AUTO_DAILY_CAP_DEFAULT);
    expect(parseAutoCap("0")).toBe(0);
    expect(parseAutoCap("120")).toBe(120);
    expect(parseAutoCap("12.7")).toBe(12);
  });

  it("a configuração tem o mesmo padrão do SendGuard, é só da administração e aceita só inteiros não negativos", () => {
    expect(OPERATION_DEFAULTS.qr_auto_daily_cap).toBe(String(QR_AUTO_DAILY_CAP_DEFAULT));
    expect(FINANCIAL_KEYS).toContain("qr_auto_daily_cap");
    expect(validateOperationSetting("qr_auto_daily_cap", "0")).toBe("0");
    expect(validateOperationSetting("qr_auto_daily_cap", 300)).toBe("300");
    expect(() => validateOperationSetting("qr_auto_daily_cap", "-1")).toThrow();
    expect(() => validateOperationSetting("qr_auto_daily_cap", "2.5")).toThrow();
  });
});

describe("limite de tempo das consultas da API", () => {
  it("padrão de 30 s, 0 desliga, valor inválido desliga", () => {
    expect(statementTimeoutMs(undefined)).toBe(30000);
    expect(statementTimeoutMs("")).toBe(30000);
    expect(statementTimeoutMs("15000")).toBe(15000);
    expect(statementTimeoutMs("0")).toBe(0);
    expect(statementTimeoutMs("-1")).toBe(0);
    expect(statementTimeoutMs("abc")).toBe(0);
  });
});
