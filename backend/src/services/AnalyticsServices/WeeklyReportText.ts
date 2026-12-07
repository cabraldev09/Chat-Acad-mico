// The weekly report of the results to the management (CRM-E): the text, from the numbers of the week and of the week before. Pure (no
// database): only counts and averages of the team go in it, never a name or a phone of a lead.
export interface WeekNumbers {
  newLeads: number;
  enrollments: number;
  conversion: number | null;
  replyMinutes: number | null;
  answeredRate: number | null;
  feePaid: number;
}
export interface Health { total: number; emDia: number; esfriando: number; parados: number }

const int = (n: number): string => Math.round(n).toLocaleString("pt-BR");
const dec = (n: number): string => (Math.round(n * 10) / 10).toLocaleString("pt-BR");
const money = (n: number): string => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const minutesLabel = (m: number | null): string =>
  m === null ? "sem dados" : m < 60 ? `${int(m)} min` : m < 48 * 60 ? `${dec(m / 60)} h` : `${dec(m / 1440)} dias`;

// "+3" / "-2" / "igual", or "+1,5 p.p." for percents; for the time of answer lower is better (the text says "mais rápido" / "mais lento")
const delta = (now: number | null, before: number | null, kind: "count" | "points" | "minutes" | "money"): string => {
  if (now === null || before === null) return "";
  const d = now - before;
  if (Math.abs(d) < (kind === "points" ? 0.05 : 0.5)) return " (igual à semana anterior)";
  if (kind === "minutes") return d < 0 ? ` (${minutesLabel(-d)} mais rápido)` : ` (${minutesLabel(d)} mais lento)`;
  const sign = d > 0 ? "+" : "-";
  const abs = Math.abs(d);
  return ` (${sign}${kind === "points" ? `${dec(abs)} p.p.` : kind === "money" ? money(abs) : int(abs)})`;
};

export const reportText = (now: WeekNumbers, before: WeekNumbers, health: Health, period: { from: string; to: string }) => {
  const br = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
  const lines = [
    `Leads novos: ${int(now.newLeads)}${delta(now.newLeads, before.newLeads, "count")}`,
    `Matrículas: ${int(now.enrollments)}${delta(now.enrollments, before.enrollments, "count")}`,
    `Conversão: ${now.conversion === null ? "sem dados" : `${dec(now.conversion)}%`}${delta(now.conversion, before.conversion, "points")}`,
    `Tempo de resposta: ${minutesLabel(now.replyMinutes)}${delta(now.replyMinutes, before.replyMinutes, "minutes")}`,
    `Taxa de resposta (até 24 h): ${now.answeredRate === null ? "sem dados" : `${dec(now.answeredRate)}%`}${delta(now.answeredRate, before.answeredRate, "points")}`,
    `Taxa de matrícula paga: ${money(now.feePaid)}${delta(now.feePaid, before.feePaid, "money")}`,
    health.total
      ? `Carteira aberta: ${int(health.total)} leads, ${int(health.emDia)} em dia, ${int(health.esfriando)} esfriando e ${int(health.parados)} parados há mais de 14 dias`
      : "Carteira aberta: nenhum lead em andamento"
  ];
  return {
    title: `Resultado da semana ${br(period.from)} a ${br(period.to)}: ${int(now.enrollments)} ${now.enrollments === 1 ? "matrícula" : "matrículas"}`,
    body: lines.join("\n"),
    lines
  };
};
