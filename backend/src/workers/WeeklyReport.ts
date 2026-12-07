import User from "../models/User";
import { getSetting, setSetting } from "../helpers/AppSettings";
import { getAppTz } from "../helpers/AppTime";
import { roleOf } from "../helpers/Roles";
import { logger } from "../utils/logger";
import { isoWeekOf, periodsBefore } from "./WeeklyCoaching";

// THE WEEKLY REPORT OF THE RESULTS TO THE MANAGEMENT (CRM-E). Every Monday from 9h (company time zone), each person of the management gets, in
// the bell and by e-mail, the numbers of the last 7 days of the consultants it may see (the coordination, those of its polos), next to the week
// before: new leads, enrollments, conversion, time of answer, share answered within 24 h, the fee paid and the health of the open portfolio.
// Only counts of the team, never data of leads. Turn it off with the setting weekly_report_enabled = "false".
export const REPORT_HOUR = 9;

const numbersOf = (t: Record<string, number | null>) => ({
  newLeads: Number(t.newLeads || 0),
  enrollments: Number(t.enrollments || 0),
  conversion: t.conversion === null || t.conversion === undefined ? null : Number(t.conversion),
  replyMinutes: t.replyMinutes === null || t.replyMinutes === undefined ? null : Number(t.replyMinutes),
  answeredRate: t.answeredRate === null || t.answeredRate === undefined ? null : Number(t.answeredRate),
  feePaid: Number(t.feePaid || 0)
});

export const runWeeklyReport = async (today: string): Promise<{ week: string; managers: number; mails: number }> => {
  const week = isoWeekOf(today);
  const { week: period, previous } = periodsBefore(today);
  const { bundlesFor, groupTotals, resolvePeriod, visibleConsultantIds } = await import("../services/AnalyticsServices/AnalyticsService");
  const { portfolioHealth } = await import("../services/AnalyticsServices/Performance");
  const { reportText } = await import("../services/AnalyticsServices/WeeklyReportText");
  const { notify, managerIds } = await import("../services/NotificationServices/Notify");
  const { sendMail } = await import("../services/MailServices/SendMail");
  const thisWeek = resolvePeriod({ range: "custom", from: period.from, to: period.to });
  const lastWeek = resolvePeriod({ range: "custom", from: previous.from, to: previous.to });
  let managers = 0;
  let mails = 0;
  const bosses = await User.findAll({ where: { id: await managerIds() } as any, attributes: ["id", "name", "email", "profile", "role"] });
  for (const boss of bosses) {
    /* eslint-disable no-await-in-loop */
    const ids = await visibleConsultantIds({ id: boss.id, profile: boss.profile, role: roleOf(boss) });
    if (!ids.length) continue;
    const now = await groupTotals(await bundlesFor(ids, thisWeek), thisWeek);
    const before = await groupTotals(await bundlesFor(ids, lastWeek), lastWeek);
    const health = await portfolioHealth(ids);
    const text = reportText(numbersOf(now), numbersOf(before), health, period);
    managers += await notify([boss.id], { kind: "weekly_report", level: "info", title: text.title, body: text.body, link: "/estatisticas", dedupeKey: `weekly_report:${week}` });
    if (boss.email) {
      const html = `<p>${text.title}</p><ul>${text.lines.map(l => `<li>${l.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</li>`).join("")}</ul><p>Os detalhes por consultor estão em Estatísticas.</p>`;
      await sendMail({ to: boss.email, subject: text.title, text: `${text.body}\n\nOs detalhes por consultor estão em Estatísticas.`, html, idempotencyKey: `weekly_report:${week}:${boss.id}` })
        .then(() => { mails += 1; })
        .catch(err => logger.warn(`Relatório semanal: e-mail para o usuário ${boss.id} não saiu: ${err}`));
    }
    /* eslint-enable no-await-in-loop */
  }
  return { week, managers, mails };
};

const tick = async (): Promise<void> => {
  try {
    if ((await getSetting("weekly_report_enabled", "true")) === "false") return;
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(new Date());
    const part = (t: string) => (parts.find(p => p.type === t) || { value: "" }).value;
    if (part("weekday") !== "Mon" || Number(part("hour")) < REPORT_HOUR) return;
    const today = `${part("year")}-${part("month")}-${part("day")}`;
    const week = isoWeekOf(today);
    // saved before sending: a restart (a deploy) does not send it twice; the dedupeKey and the idempotency key also guard each person
    if ((await getSetting("weekly_report_last", "")) === week) return;
    await setSetting("weekly_report_last", week);
    const out = await runWeeklyReport(today);
    logger.info(`Weekly report ${out.week}: ${out.managers} notice(s), ${out.mails} e-mail(s)`);
  } catch (err) {
    logger.warn(`Weekly report failed: ${err}`);
  }
};

export const startWeeklyReport = (): void => {
  setInterval(tick, Number(process.env.WEEKLY_REPORT_MS) || 30 * 60000);
};
