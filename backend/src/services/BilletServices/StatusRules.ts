// ESP-024 C.3 and B.4: THE STATE OF A SLIP, with no database and no clock of its own (the caller gives `today`), so the tests move the calendar.
//
// RULE OF GOLD: "pago" exists only with a recorded payment (today: the manual payment of the administrator, with a reason). "Vencido" is NOT
// kept and is NOT "did not pay": it is derived from the calendar and says only "due date passed, no confirmation of payment" (the student may
// have paid). Nothing here ever turns a slip into "pago" by inference.

export const PAY_STATUSES = ["nao_verificado", "pago_informado", "pago"] as const;
export type PayStatus = typeof PAY_STATUSES[number];
export const SITUATIONS = ["aguardando", "registrado", "enviado", "pago", "pago_informado", "em_analise", "cancelado", "vencido_sem_confirmacao"] as const;
export type Situation = typeof SITUATIONS[number];

// "pago informado" is valid for 14 days (billets_paid_informed_days, 3 to 30)
export const PAID_INFORMED_DAYS = 14;

export interface BilletFacts {
  checkStatus: string;
  payStatus: string | null;
  paidInformedUntil: Date | string | null;
  holdAt: Date | string | null;
  canceledAt: Date | string | null;
  supersededById?: number | null;
  dueDate: string | null;
  // the slip had a WhatsApp or e-mail send that left (enviado, entregue or lido)
  sent: boolean;
}

const ymd = (d: Date): string => d.toISOString().slice(0, 10);
const parseDay = (s: string): Date => new Date(`${s.slice(0, 10)}T12:00:00Z`);
export const addDays = (day: string, n: number): string => ymd(new Date(parseDay(day).getTime() + n * 86400000));
const weekday = (day: string): number => parseDay(day).getUTCDay();

// the due date that counts (B.5): a Saturday, a Sunday or a holiday goes to the next business day (holidays: a list per polo, empty by default)
export const effectiveDueDate = (due: string | null | undefined, holidays: string[] = []): string | null => {
  if (!due || !/^\d{4}-\d{2}-\d{2}/.test(due)) return null;
  const off = new Set(holidays.map(h => String(h).slice(0, 10)));
  let day = due.slice(0, 10);
  for (let i = 0; i < 40 && (weekday(day) === 0 || weekday(day) === 6 || off.has(day)); i += 1) day = addDays(day, 1);
  return day;
};

// the payment state as of NOW: a "pago informado" past its 14 days is "nao_verificado" again (a worker also resets the stored value)
export const effectivePayStatus = (f: Pick<BilletFacts, "payStatus" | "paidInformedUntil">, now: Date): PayStatus => {
  const stored = String(f.payStatus || "nao_verificado");
  if (stored === "pago") return "pago";
  if (stored === "pago_informado" && f.paidInformedUntil && new Date(f.paidInformedUntil).getTime() > now.getTime()) return "pago_informado";
  return "nao_verificado";
};

// the situation shown on the screen: precedence cancelado > pago > pago_informado > em_analise > vencido_sem_confirmacao > enviado > registrado > aguardando
export const situationOf = (f: BilletFacts, today: string, now: Date, holidays: string[] = []): Situation => {
  if (f.canceledAt) return "cancelado";
  const pay = effectivePayStatus(f, now);
  if (pay === "pago") return "pago";
  if (pay === "pago_informado") return "pago_informado";
  if (f.holdAt) return "em_analise";
  // a slip that is registered (conferred) and whose due date has passed, with nobody saying it was paid
  const effective = effectiveDueDate(f.dueDate, holidays);
  if (f.checkStatus === "ok" && effective && effective < today) return "vencido_sem_confirmacao";
  if (f.sent) return "enviado";
  if (f.checkStatus === "ok") return "registrado";
  return "aguardando";
};

export interface Counted { situation: Situation; amountCents: number | null; sent: boolean }
export interface PaymentCounts {
  total: number; enviados: number; pagos: number; pagoInformado: number; pendentes: number; vencidosSemConfirmacao: number; emAnalise: number;
  cancelados: number; aguardando: number; totalCents: number; paidCents: number;
}
export const emptyCounts = (): PaymentCounts => ({ total: 0, enviados: 0, pagos: 0, pagoInformado: 0, pendentes: 0, vencidosSemConfirmacao: 0, emAnalise: 0, cancelados: 0, aguardando: 0, totalCents: 0, paidCents: 0 });

// the numbers of a polo and month: only slips that exist (a student with none is not counted here). pendentes = registered or sent and not yet due.
export const paymentCounts = (items: Counted[]): PaymentCounts => {
  const c = emptyCounts();
  for (const it of items) {
    c.total += 1;
    if (it.sent) c.enviados += 1;
    if (it.situation !== "cancelado") c.totalCents += it.amountCents || 0;
    if (it.situation === "pago") { c.pagos += 1; c.paidCents += it.amountCents || 0; }
    else if (it.situation === "pago_informado") c.pagoInformado += 1;
    else if (it.situation === "vencido_sem_confirmacao") c.vencidosSemConfirmacao += 1;
    else if (it.situation === "em_analise") c.emAnalise += 1;
    else if (it.situation === "cancelado") c.cancelados += 1;
    else if (it.situation === "aguardando") c.aguardando += 1;
    else c.pendentes += 1;
  }
  return c;
};

// what stops a slip from going out (the sending and the reminder, ESP-024 C.4): canceled, paid, "pago informado" still valid, or held "em análise".
// Checked when the batch is made, when it is read again for the approval, and AGAIN at the moment of each send (a slip paid between the approval and
// the queue does not go out). null = nothing stops it.
export type BlockReason = "boleto_cancelado" | "baixa_registrada" | "pago_informado" | "em_analise";
export const blockReason = (f: Pick<BilletFacts, "payStatus" | "paidInformedUntil" | "holdAt" | "canceledAt" | "supersededById">, now: Date): BlockReason | null => {
  if (f.canceledAt || f.supersededById) return "boleto_cancelado";
  const pay = effectivePayStatus(f, now);
  if (pay === "pago") return "baixa_registrada";
  if (pay === "pago_informado") return "pago_informado";
  if (f.holdAt) return "em_analise";
  return null;
};
