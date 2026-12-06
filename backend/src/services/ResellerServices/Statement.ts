import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import { feeAmount, platformFeeOf } from "../../helpers/PlatformFee";
import { WalletCheck, walletView } from "./PlatformWallet";

// ESP-018 — what one environment owes the reseller in a month, from its own data (asked by the panel with the read-only token of the environment).
// Only counts and values: never a student. A month is YYYY-MM in UTC.
export interface Statement {
  mes: string;
  taxaPlataformaPct: number | null;
  taxasCobradas: { quantidade: number; valor: number };
  taxasPagas: { quantidade: number; valor: number };
  viaSplit: number;
  aFaturar: number;
  pagasForaDoSistema: { quantidade: number; valor: number; taxa: number };
  estornos: { quantidade: number; credito: number };
  // refunds marked by the client and not confirmed by Efí: never a credit; the reseller checks them (Segurança S-C1)
  estornosAConferir: { quantidade: number; taxa: number };
  // the Wallet ID of the platform in this environment: last 4 characters and whether Efí accepted it (Segurança S-C3)
  walletPlataforma: WalletCheck | null;
}

export const monthBounds = (mes: string): { from: Date; to: Date } => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error("ERR_INVALID_MONTH");
  const [y, m] = mes.split("-").map(Number);
  return { from: new Date(Date.UTC(y, m - 1, 1)), to: new Date(Date.UTC(y, m, 1)) };
};
export const currentMonth = (now = new Date()): string => now.toISOString().slice(0, 7);
const money = (n: unknown): number => Math.round(Number(n || 0) * 100) / 100;
const rows = async (sql: string, replacements: Record<string, any>): Promise<any[]> => (await sequelize.query(sql, { replacements, type: QueryTypes.SELECT })) as any[];

// the fee the proposal promised (the last sent one): what a fee paid outside the system is counted by, as the contract says
const proposalFee = (params: string | null): number => {
  try { const n = Number(JSON.parse(String(params || "{}"))?.params?.enrollmentFee); return n > 0 ? n : 0; } catch { return 0; }
};

export const buildStatement = async (mes: string): Promise<Statement> => {
  const { from, to } = monthBounds(mes);
  const fee = platformFeeOf();
  const r = { from, to };
  const [issued] = await rows(`SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS v FROM "Payments" WHERE kind = 'matricula' AND "createdAt" >= :from AND "createdAt" < :to AND status <> 'cancelled'`, r);
  const [paid] = await rows(`SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE("paidAmount", amount)), 0) AS v,
      COALESCE(SUM(CASE WHEN "platformFeeMode" = 'split' THEN "platformFeeAmount" END), 0) AS split,
      COALESCE(SUM(CASE WHEN "platformFeeMode" = 'fatura' THEN "platformFeeAmount" END), 0) AS fatura
    FROM "Payments" WHERE kind = 'matricula' AND "paidAt" >= :from AND "paidAt" < :to AND status IN ('paid', 'refunded')`, r);
  // only a refund confirmed by Efí is a credit: the client's administrator, who pays the reseller, could otherwise mark paid fees as refunded
  const [refunded] = await rows(`SELECT COUNT(*) FILTER (WHERE "refundSource" = 'efi') AS n,
      COALESCE(SUM("platformFeeAmount") FILTER (WHERE "refundSource" = 'efi'), 0) AS c,
      COUNT(*) FILTER (WHERE COALESCE("refundSource", '') <> 'efi') AS hn,
      COALESCE(SUM("platformFeeAmount") FILTER (WHERE COALESCE("refundSource", '') <> 'efi'), 0) AS hc
    FROM "Payments" WHERE kind = 'matricula' AND "refundedAt" >= :from AND "refundedAt" < :to AND "platformFeeAmount" IS NOT NULL`, r);
  // enrolled in the month with no fee charged in the system: the fee of the sent proposal counts, "a faturar" (only when the fee is on)
  const outside = fee
    ? await rows(`SELECT (SELECT p.params FROM "Proposals" p WHERE p."leadId" = l.id AND p.status = 'sent' ORDER BY p."sentAt" DESC NULLS LAST, p.id DESC LIMIT 1) AS params
        FROM "Leads" l WHERE l."enrolledAt" >= :from AND l."enrolledAt" < :to
          AND NOT EXISTS (SELECT 1 FROM "Payments" x WHERE x."leadId" = l.id AND x.kind = 'matricula' AND x.status IN ('paid', 'refunded'))`, r)
    : [];
  const outsideFees = outside.map(o => proposalFee(o.params)).filter(v => v > 0);
  const outsideValue = money(outsideFees.reduce((s, v) => s + v, 0));
  const outsideFee = fee ? money(outsideFees.reduce((s, v) => s + feeAmount(v, fee.pct), 0)) : 0;
  return {
    mes,
    taxaPlataformaPct: fee ? fee.pct : null,
    taxasCobradas: { quantidade: Number(issued.n) || 0, valor: money(issued.v) },
    taxasPagas: { quantidade: Number(paid.n) || 0, valor: money(paid.v) },
    viaSplit: money(paid.split),
    aFaturar: money(Number(paid.fatura) + outsideFee),
    pagasForaDoSistema: { quantidade: outsideFees.length, valor: outsideValue, taxa: outsideFee },
    estornos: { quantidade: Number(refunded.n) || 0, credito: money(refunded.c) },
    estornosAConferir: { quantidade: Number(refunded.hn) || 0, taxa: money(refunded.hc) },
    walletPlataforma: await walletView()
  };
};
