// ESP-018 — THE FEE OF THE PLATFORM (the reseller): a percentage of every enrollment fee charged in this environment goes to the reseller's Efí
// account by the split of the charge, beside the consultant's share. Set only by the reseller, by the environment of the client
// (PLATFORM_FEE_PCT, PLATFORM_PAYEE_CODE): the client sees it on each charge but cannot change it. Empty = off (the operation of the owner).
// When the split cannot carry it (Efí refused it, a plain Pix, a fee paid outside the system), the charge to the student goes out as always and
// the fee is "a faturar": the reseller bills it with the monthly invoice.

export interface PlatformFee { pct: number; payeeCode: string }

export const platformFeeOf = (env: NodeJS.ProcessEnv = process.env): PlatformFee | null => {
  const pct = Number(String(env.PLATFORM_FEE_PCT ?? "").replace(",", "."));
  const code = String(env.PLATFORM_PAYEE_CODE || "").trim();
  if (!Number.isFinite(pct) || pct <= 0 || pct > 50) return null;
  // a fee with no Wallet ID still counts: it is all "a faturar"
  return { pct: Math.round(pct * 100) / 100, payeeCode: /^[A-Za-z0-9]{6,64}$/.test(code) ? code : "" };
};

export const feeAmount = (amount: number, pct: number): number => Math.round(Number(amount) * pct) / 100;

// NOTE: the enrollment fee is now issued through helpers/FeeSplit (the consultant, the polo and this platform fee in one plan, with the order of
// what is dropped when Efí refuses a Wallet ID). splitWays below is kept, with its tests, as the rule of the consultant plus the platform alone.
// The ways to issue one charge, in order (Efí basis points: 10000 = all of it). The shares never pass 100%: the platform keeps its percentage
// and the consultant's share is what is left of their configured one. When Efí refuses a split (4xx), the next way is tried:
//   both → consultant only (the platform fee becomes "a faturar") → nobody (the consultant's share is paid by hand, as before)
export interface SplitWay { repasses: Array<{ payeeCode: string; percentage: number }>; platformInSplit: boolean; consultantInSplit: boolean }
export const splitWays = (consultant: { code: string | null; pct: number } | null, fee: PlatformFee | null): SplitWay[] => {
  const platformBp = fee && fee.payeeCode ? Math.round(fee.pct * 100) : 0;
  const consultantBp = consultant && consultant.code ? Math.max(0, Math.min(Math.round(consultant.pct * 100), 10000 - platformBp)) : 0;
  const c = consultantBp > 0 ? { payeeCode: consultant!.code as string, percentage: consultantBp } : null;
  const p = platformBp > 0 ? { payeeCode: fee!.payeeCode, percentage: platformBp } : null;
  const ways: SplitWay[] = [];
  if (c && p) ways.push({ repasses: [c, p], platformInSplit: true, consultantInSplit: true });
  if (p && !c) ways.push({ repasses: [p], platformInSplit: true, consultantInSplit: false });
  if (c) ways.push({ repasses: [c], platformInSplit: false, consultantInSplit: true });
  ways.push({ repasses: [], platformInSplit: false, consultantInSplit: false });
  return ways;
};
