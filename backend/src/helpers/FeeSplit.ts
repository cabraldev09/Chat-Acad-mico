// How the enrollment fee is split at Efí between the consultant, the polo and the institution (services/PaymentServices/EnrollmentPayments.ts).
// Pure, so it is tested alone (tests/channels/fee-split.test.ts). The rules of Efí (dev.efipay.com.br/docs/api-cobrancas/split-de-pagamento):
// several accounts may receive from the same item; the percentage is in hundredths (2500 = 25%); the sum may not pass 100% (the charge is
// refused) and what is left stays with the account that issues the charge (the institution); a repasse of 0% is refused; and one account
// may not receive twice in the same item.

export interface Share { code: string | null | undefined; pct: number }
export interface Repasse { payeeCode: string; percentage: number }
export interface SplitPlan {
  repasses: Repasse[];
  consultantCode: string | null;
  consultantPct: number;
  poloCode: string | null;
  poloPct: number;
  // the polo's share was cut so the sum fits in 100%
  capped: boolean;
}

export const validWallet = (code: unknown): string | null => {
  const c = String(code || "").trim();
  return /^[A-Za-z0-9]{6,64}$/.test(c) ? c : null;
};

// the share of a polo typed in Configurações: a whole number from 0 (no share) to 99
export const poloPctOf = (raw: unknown): number => {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(99, n);
};

export const splitFits = (consultantPct: number, poloPct: number): boolean => Number(consultantPct || 0) + Number(poloPct || 0) <= 100;

const build = (consultantCode: string | null, consultantPct: number, poloCode: string | null, poloPct: number, capped: boolean): SplitPlan => {
  const repasses: Repasse[] = [];
  if (consultantCode && consultantPct > 0) repasses.push({ payeeCode: consultantCode, percentage: consultantPct * 100 });
  if (poloCode && poloPct > 0) {
    const same = repasses.find(r => r.payeeCode.toLowerCase() === poloCode.toLowerCase());
    if (same) same.percentage += poloPct * 100;
    else repasses.push({ payeeCode: poloCode, percentage: poloPct * 100 });
  }
  return { repasses, consultantCode: consultantPct > 0 ? consultantCode : null, consultantPct, poloCode: poloPct > 0 ? poloCode : null, poloPct, capped };
};

// consultant: the Wallet ID of the lead's consultant and the share of Configurações; polo: the Wallet ID and the share of the lead's polo
export const planRepasses = (consultant: Share | null, polo: Share | null): SplitPlan => {
  const cCode = validWallet(consultant?.code);
  const cPct = cCode ? Math.min(100, Math.max(0, Math.round(Number(consultant?.pct) || 0))) : 0;
  const pCode = validWallet(polo?.code);
  let pPct = pCode ? poloPctOf(polo?.pct) : 0;
  let capped = false;
  if (cPct + pPct > 100) {
    pPct = Math.max(0, 100 - cPct);
    capped = true;
  }
  return build(cCode, cPct, pCode, pPct, capped);
};

// when Efí refuses the charge for the data (a Wallet ID that is not an Efí account, or is the institution's own), the student must still get
// the charge: first without the polo, then without the consultant, at last with no repasse (the institution receives all and repays by hand)
export const fallbackPlans = (plan: SplitPlan): SplitPlan[] => {
  const out: SplitPlan[] = [];
  const both = !!plan.consultantCode && !!plan.poloCode && plan.repasses.length === 2;
  if (both) {
    out.push(build(plan.consultantCode, plan.consultantPct, null, 0, plan.capped));
    out.push(build(null, 0, plan.poloCode, plan.poloPct, plan.capped));
  }
  if (plan.repasses.length) out.push(build(null, 0, null, 0, plan.capped));
  return out;
};
