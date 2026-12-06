import { getAppTz } from "../../helpers/AppTime";
import { grossOf } from "../../helpers/CommissionRules";
import { LEAD_IN_INSTITUTION, rows } from "./AnalyticsService";

// THE MONEY EACH CONSULTANT BRINGS, from the database only (no AI, no guess):
//   feePaid            the enrollment fee really paid: Payments of kind "matricula" with status "paid" and paidAt inside the period, by what
//                      was paid (else the amount charged: CommissionRules.grossOf), for the owner of the lead.
//   monthlyContracted  for each enrollment of the period (the same rule of computeMetrics: Leads.wonAt for the lead's course, plus each extra
//                      course of LeadEnrollments.enrolledAt, so nothing counts twice), the first monthly fee of the lead's latest accepted
//                      proposal of that course (else the latest sent one); with no proposal, the monthly fee of the course, counted in
//                      monthlyEstimated so the screen can say "estimado".
// The pure part (summarizeRevenue) is tested alone; the queries are below it.

export interface FeePayment { ownerId: number | null; kind: string; status: string; paidAt: Date | string | null; amount: any; paidAmount: any }
export interface EnrollmentRow { userId: number; leadId: number; courseId: number | null; main: boolean }
export interface ProposalRow { id: number; leadId: number; courseId: number | null; status: string; firstMonthly: any; at: Date | string | null }
export interface Revenue { userId: number; feePaid: number; feePayments: number; enrollments: number; monthlyContracted: number; monthlyEstimated: number }

const cents = (v: any): number => Math.round((Number(v) || 0) * 100);

export const isFeePaid = (p: FeePayment, start: Date, end: Date): boolean => {
  if (p.kind !== "matricula" || p.status !== "paid" || !p.paidAt) return false;
  const at = new Date(p.paidAt).getTime();
  return at >= start.getTime() && at <= end.getTime();
};

const time = (v: Date | string | null): number => (v ? new Date(v).getTime() : 0);
const latest = (list: ProposalRow[]): ProposalRow | undefined => [...list].sort((a, b) => time(b.at) - time(a.at) || b.id - a.id)[0];

// the monthly fee of one enrollment: the proposal of that course (the main course also takes a proposal with no course), else the course
export const monthlyFor = (e: EnrollmentRow, proposals: ProposalRow[], courseFee: Map<number, number>): { value: number; estimated: boolean } => {
  const mine = proposals.filter(p => p.leadId === e.leadId && Number(p.firstMonthly) > 0
    && (e.main ? p.courseId === null || e.courseId === null || p.courseId === e.courseId : p.courseId === e.courseId));
  const pick = latest(mine.filter(p => p.status === "accepted")) || latest(mine.filter(p => p.status === "sent"));
  if (pick) return { value: Number(pick.firstMonthly), estimated: false };
  const fee = e.courseId ? Number(courseFee.get(e.courseId) || 0) : 0;
  return fee > 0 ? { value: fee, estimated: true } : { value: 0, estimated: false };
};

export const summarizeRevenue = (
  ids: number[], period: { start: Date; end: Date }, payments: FeePayment[], enrollments: EnrollmentRow[], proposals: ProposalRow[], courseFee: Map<number, number>
): Map<number, Revenue> => {
  const acc = new Map(ids.map(id => [id, { userId: id, fee: 0, feePayments: 0, enrollments: 0, monthly: 0, monthlyEstimated: 0 }]));
  payments.forEach(p => {
    const a = p.ownerId === null ? undefined : acc.get(Number(p.ownerId));
    if (!a || !isFeePaid(p, period.start, period.end)) return;
    a.fee += cents(grossOf(p));
    a.feePayments += 1;
  });
  enrollments.forEach(e => {
    const a = acc.get(Number(e.userId));
    if (!a) return;
    const m = monthlyFor(e, proposals, courseFee);
    a.enrollments += 1;
    a.monthly += cents(m.value);
    if (m.estimated) a.monthlyEstimated += 1;
  });
  return new Map([...acc.values()].map(a => [a.userId, {
    userId: a.userId, feePaid: a.fee / 100, feePayments: a.feePayments, enrollments: a.enrollments, monthlyContracted: a.monthly / 100, monthlyEstimated: a.monthlyEstimated
  }]));
};

// the fee payments of the period of the leads of these consultants (only the paid ones; the pure rule checks again)
const feePayments = (ids: number[], start: Date, end: Date): Promise<any[]> => rows(
  `SELECT l.ownerId, p.kind, p.status, p.paidAt, p.amount, p.paidAmount FROM Payments p JOIN Leads l ON l.id = p.leadId
   WHERE p.kind = 'matricula' AND p.status = 'paid' AND p.paidAt BETWEEN :from AND :to AND l.ownerId IN (:ids) AND ${LEAD_IN_INSTITUTION}`,
  { ids, from: start, to: end }
);

export const revenueByConsultant = async (period: { start: Date; end: Date }, ids: number[]): Promise<Map<number, Revenue>> => {
  if (!ids.length) return new Map();
  const rep = { ids, from: period.start, to: period.end };
  const payments = await feePayments(ids, period.start, period.end);
  // the same enrollments of computeMetrics: the lead won in the period (its course) and each extra course enrolled in the period
  const enrollments = await rows(
    `SELECT l.ownerId AS userId, l.id AS leadId, l.courseId, 1 AS main FROM Leads l WHERE l.ownerId IN (:ids) AND l.wonAt BETWEEN :from AND :to AND l.isHistorical = false AND ${LEAD_IN_INSTITUTION}
     UNION ALL SELECT e.ownerId AS userId, e.leadId, e.courseId, 0 AS main FROM LeadEnrollments e JOIN Leads l ON l.id = e.leadId WHERE e.ownerId IN (:ids) AND e.enrolledAt BETWEEN :from AND :to AND ${LEAD_IN_INSTITUTION}`,
    rep
  );
  const leadIds = [...new Set(enrollments.map(e => Number(e.leadId)))];
  const proposals = leadIds.length
    ? await rows(`SELECT id, leadId, courseId, status, firstMonthly, COALESCE(sentAt, createdAt) AS at FROM Proposals WHERE leadId IN (:leadIds) AND status IN ('accepted', 'sent')`, { leadIds })
    : [];
  const courseIds = [...new Set(enrollments.map(e => Number(e.courseId)).filter(Boolean))];
  const courses = courseIds.length ? await rows(`SELECT id, monthlyFee FROM Courses WHERE id IN (:courseIds)`, { courseIds }) : [];
  return summarizeRevenue(
    ids, period,
    payments.map(p => ({ ownerId: p.ownerId === null ? null : Number(p.ownerId), kind: p.kind, status: p.status, paidAt: p.paidAt, amount: p.amount, paidAmount: p.paidAmount })),
    enrollments.map(e => ({ userId: Number(e.userId), leadId: Number(e.leadId), courseId: e.courseId ? Number(e.courseId) : null, main: Number(e.main) === 1 })),
    proposals.map(p => ({ id: Number(p.id), leadId: Number(p.leadId), courseId: p.courseId ? Number(p.courseId) : null, status: String(p.status), firstMonthly: p.firstMonthly, at: p.at })),
    new Map(courses.map(c => [Number(c.id), Number(c.monthlyFee) || 0]))
  );
};

// the fee paid per consultant and day (company time zone), for the line of each day
export const feePaidByDay = async (period: { start: Date; end: Date }, ids: number[]): Promise<Map<number, Map<string, number>>> => {
  const out = new Map<number, Map<string, number>>();
  if (!ids.length) return out;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz(), year: "numeric", month: "2-digit", day: "2-digit" });
  (await feePayments(ids, period.start, period.end)).forEach(p => {
    if (!isFeePaid(p, period.start, period.end)) return;
    const id = Number(p.ownerId);
    const m = out.get(id) || new Map<string, number>();
    const d = day.format(new Date(p.paidAt));
    m.set(d, (cents(m.get(d) || 0) + cents(grossOf(p))) / 100);
    out.set(id, m);
  });
  return out;
};
