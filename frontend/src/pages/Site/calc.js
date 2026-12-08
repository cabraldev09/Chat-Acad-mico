// The revenue simulator of the site (sections/Calculator.js), as a pure function: the visitor types the numbers of their own polo and how many
// more enrolments per month they want to simulate. Nothing here is a promise of the product: it is plain arithmetic on the visitor's numbers.
//   leads       leads per month
//   conversion  percentage of the leads that become enrolments today (0 to 100)
//   fee         enrolment fee (taxa de matrícula), in reais
//   monthly     average monthly tuition (mensalidade), in reais
//   extra       how many more enrolments per month the visitor wants to simulate
// The year sum assumes that every extra student of each month keeps paying until the end of the 12 months (said on the screen).

const num = (v) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const simulate = (input = {}) => {
  const leads = Math.floor(num(input.leads));
  const conversion = Math.min(100, num(input.conversion));
  const fee = num(input.fee);
  const monthly = num(input.monthly);
  const now = Math.round((leads * conversion) / 100 * 10) / 10;
  // never more enrolments than leads
  const extra = Math.min(Math.floor(num(input.extra)), Math.max(0, Math.floor(leads - now)));
  const after = now + extra;
  const feesPerMonth = extra * fee;
  const tuitionPerMonth = extra * monthly;
  // month 1 has 1 group of extra students paying, month 2 has 2... month 12 has 12: 1 + 2 + ... + 12 = 78 monthly payments per extra student-group
  const year = feesPerMonth * 12 + tuitionPerMonth * 78;
  return {
    leads, conversion, fee, monthly, extra,
    now,
    after,
    conversionAfter: leads ? Math.round((after / leads) * 1000) / 10 : 0,
    feesPerMonth,
    tuitionPerMonth,
    year,
  };
};

export const brl = (v) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
