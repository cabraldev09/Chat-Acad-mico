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
  // ESP-018: the platform (the reseller) takes its percentage first, in the same split; null when it has no Wallet ID or no percentage
  platformCode: string | null;
  platformPct: number;
  // a share (the consultant's or the polo's) was cut so the sum fits in 100%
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

const build = (consultantCode: string | null, consultantPct: number, poloCode: string | null, poloPct: number, capped: boolean, platformCode: string | null = null, platformPct = 0): SplitPlan => {
  const repasses: Repasse[] = [];
  const platformBp = platformCode && platformPct > 0 ? Math.round(platformPct * 100) : 0;
  // the platform keeps its percentage: the consultant gets what is left of the configured one
  const consultantBp = consultantCode && consultantPct > 0 ? Math.min(consultantPct * 100, 10000 - platformBp) : 0;
  if (consultantBp > 0) repasses.push({ payeeCode: consultantCode as string, percentage: Math.round(consultantBp) });
  if (poloCode && poloPct > 0) {
    const same = repasses.find(r => r.payeeCode.toLowerCase() === poloCode.toLowerCase());
    if (same) same.percentage += poloPct * 100;
    else repasses.push({ payeeCode: poloCode, percentage: poloPct * 100 });
  }
  if (platformBp > 0) repasses.push({ payeeCode: platformCode as string, percentage: platformBp });
  return {
    repasses,
    consultantCode: consultantPct > 0 ? consultantCode : null,
    consultantPct,
    poloCode: poloPct > 0 ? poloCode : null,
    poloPct,
    platformCode: platformBp > 0 ? platformCode : null,
    platformPct: platformBp > 0 ? platformPct : 0,
    capped
  };
};

// consultant: the Wallet ID of the lead's consultant and the share of Configurações; polo: the Wallet ID and the share of the lead's polo;
// platform: the Wallet ID and the percentage of the reseller (helpers/PlatformFee), optional. Priority when the sum would pass 100%:
// the platform keeps its percentage, then the consultant, then the polo gets what is left.
export const planRepasses = (consultant: Share | null, polo: Share | null, platform: Share | null = null): SplitPlan => {
  const cCode = validWallet(consultant?.code);
  const cPct = cCode ? Math.min(100, Math.max(0, Math.round(Number(consultant?.pct) || 0))) : 0;
  const pCode = validWallet(polo?.code);
  let pPct = pCode ? poloPctOf(polo?.pct) : 0;
  const plCode = validWallet(platform?.code);
  const plPctRaw = plCode ? Math.round((Number(platform?.pct) || 0) * 100) / 100 : 0;
  const plPct = plPctRaw > 0 ? Math.min(100, plPctRaw) : 0;
  const room = 10000 - Math.round(plPct * 100);
  let capped = cPct * 100 > room;
  const consultantBp = Math.min(cPct * 100, room);
  const poloMax = Math.max(0, Math.floor((room - consultantBp) / 100));
  if (pPct > poloMax) {
    pPct = poloMax;
    capped = true;
  }
  return build(cCode, cPct, pCode, pPct, capped, plPct > 0 ? plCode : null, plPct);
};

// when Efí refuses the charge for the data (a Wallet ID that is not an Efí account, or is the institution's own), the student must still get
// the charge. The order of what is dropped: the platform first (its fee becomes "a faturar" in the monthly invoice), then the polo, then the
// consultant, at last with no repasse (the institution receives all and repays by hand)
export const fallbackPlans = (plan: SplitPlan): SplitPlan[] => {
  const out: SplitPlan[] = [];
  let cur = plan;
  if (plan.platformCode) {
    cur = build(plan.consultantCode, plan.consultantPct, plan.poloCode, plan.poloPct, plan.capped);
    out.push(cur);
  }
  const both = !!cur.consultantCode && !!cur.poloCode && cur.repasses.length === 2;
  if (both) {
    out.push(build(cur.consultantCode, cur.consultantPct, null, 0, cur.capped));
    out.push(build(null, 0, cur.poloCode, cur.poloPct, cur.capped));
  }
  if (cur.repasses.length) out.push(build(null, 0, null, 0, cur.capped));
  return out;
};
