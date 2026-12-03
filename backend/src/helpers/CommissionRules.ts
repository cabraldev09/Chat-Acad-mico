// The rules of the commission of the enrollment fee (controllers/CommissionController.ts), pure so they are tested alone
// (tests/channels/commission-rules.test.ts). Efí splits the payment to the consultant's wallet at the moment the student pays, so with a wallet
// registered the commission is "received" as soon as the payment is confirmed. Without a wallet the money stays with the company: the commission
// is "owed" until someone repays it by hand and marks it as paid.
//   received   paid by the student and sent to the wallet (or repaid by hand)
//   owed       paid by the student, kept by the company, not yet repaid
//   waiting    the student has not paid yet
//   cancelled  charge cancelled or expired
export const BUCKETS = ["received", "owed", "waiting", "cancelled"] as const;
export type Bucket = typeof BUCKETS[number];

export interface CommissionPayment {
  status: string;
  recipientCode?: string | null;
  commissionSettledAt?: Date | string | null;
  splitPct?: number | string | null;
  paidAmount?: number | string | null;
  amount?: number | string | null;
}

export const bucketOf = (p: CommissionPayment): Bucket => {
  if (p.status === "paid") return p.recipientCode || p.commissionSettledAt ? "received" : "owed";
  if (p.status === "pending" || p.status === "scheduled") return "waiting";
  return "cancelled";
};

// the share of the consultant in Configurações (efi_consultant_pct): 1 to 100, 100 when empty or invalid
export const defaultPctOf = (raw: any): number => Math.min(100, Math.max(1, Number(raw) || 100));

// the split agreed on the charge counts only when it really went to a wallet; else the share of Configurações
export const pctOf = (p: CommissionPayment, defaultPct: number): number => (p.splitPct && p.recipientCode ? Number(p.splitPct) : defaultPct);

// what was paid (else the amount charged)
export const grossOf = (p: CommissionPayment): number => Number(p.paidAmount || p.amount || 0);

// the commission of one payment, in reais rounded to the cent
export const commissionOf = (gross: number, pct: number): number => Math.round(gross * pct) / 100;

// count and total of each bucket (the totals added cent by cent)
export const summarize = (rows: Array<{ bucket: Bucket; commission: number }>): Record<Bucket, { count: number; total: number }> => {
  const summary = {} as Record<Bucket, { count: number; total: number }>;
  BUCKETS.forEach(b => { summary[b] = { count: 0, total: 0 }; });
  rows.forEach(r => {
    summary[r.bucket].count += 1;
    summary[r.bucket].total = Math.round((summary[r.bucket].total + r.commission) * 100) / 100;
  });
  return summary;
};

// the home screen of a person: received, owed and waiting (cancelled is left out)
export const userSummary = (payments: CommissionPayment[], defaultPct: number): Record<string, { count: number; total: number }> => {
  const out: Record<string, { count: number; total: number }> = { received: { count: 0, total: 0 }, owed: { count: 0, total: 0 }, waiting: { count: 0, total: 0 } };
  payments.forEach(p => {
    const b = bucketOf(p);
    if (!out[b]) return;
    const pct = pctOf(p, defaultPct);
    out[b].count += 1;
    out[b].total = Math.round((out[b].total + (grossOf(p) * pct) / 100) * 100) / 100;
  });
  return out;
};
