import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDollarSign, MessagesSquare, RefreshCw, UserCheck, Zap } from "lucide-react";

import api from "../../services/api";
import { i18n } from "../../translate/i18n";
import "../../styles/agentes-v2.css";

// G2 (ui_v2_agentes): the results of the agent in one place, from what the system already records (GET /ai-agents/:id/usage and /central):
// conversations it answered in the last 7 days, the ones it passed to the team, the ones it solved with nobody, the cost and the cost per
// conversation, the calls to the AI by day and by weekday, and the failures of the last 30 days. Nothing here changes the agent.
export const t = (key, values) => i18n.t(`agentes.analises.${key}`, { ...(values || {}), interpolation: { escapeValue: false } });
const nf = (n) => Number(n || 0).toLocaleString("pt-BR");
const usd = (n) => `US$ ${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// what the screen shows, from the two answers (tested without the screen)
export const summaryOf = (usage, central) => {
  const conversations = Number((usage && usage.conversations) || 0);
  const week = (central && central.week) || {};
  const handed = Number(week.handedOver || 0);
  const solved = Math.max(0, conversations - handed);
  const cost = usage && usage.costUsd !== null && usage.costUsd !== undefined ? Number(usage.costUsd) : null;
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  ((usage && usage.perDay) || []).forEach((d) => { const day = new Date(`${d.day}T12:00:00`); if (!Number.isNaN(day.getTime())) byWeekday[day.getDay()] += Number(d.calls || 0); });
  return {
    conversations,
    handed,
    solved,
    solvedRate: conversations ? Math.round((solved / conversations) * 100) : null,
    unanswered: Number(week.unanswered || 0),
    cost,
    costPerConversation: cost !== null && conversations ? cost / conversations : null,
    calls: Number((usage && usage.total && usage.total.calls) || 0),
    errors30: Number((central && central.last30days && central.last30days.errors) || 0),
    perDay: (usage && usage.perDay) || [],
    byWeekday,
  };
};

const Stat = ({ icon: Icon, label, value, hint, tone }) => (
  <div className="ag-card ag-stat">
    <div className="ag-stat-top"><span>{label}</span><span className="ag-stat-icon" aria-hidden="true"><Icon size={18} /></span></div>
    <div className="ag-stat-value" data-tone={tone}>{value}</div>
    {hint ? <div className="ag-stat-hint">{hint}</div> : null}
  </div>
);

const Bars = ({ rows, label }) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="ag-bars" role="img" aria-label={`${label}: ${rows.map((r) => `${r.label} ${nf(r.value)}`).join("; ")}`}>
      {rows.map((r) => (
        <div key={r.label} className="ag-bar-col" title={`${r.label}: ${nf(r.value)}`}>
          <span className="ag-bar" style={{ height: `${Math.round((r.value / max) * 100)}%` }} />
          <span className="ag-bar-cap">{r.label}</span>
        </div>
      ))}
    </div>
  );
};

const AnalysesTab = ({ agentId }) => {
  const [state, setState] = useState({ loading: true, error: false, data: null });
  const load = useCallback(() => {
    setState({ loading: true, error: false, data: null });
    return Promise.all([api.get(`/ai-agents/${agentId}/usage`, { params: { days: 7 } }), api.get(`/ai-agents/${agentId}/central`)])
      .then(([u, c]) => setState({ loading: false, error: false, data: summaryOf(u.data, c.data) }))
      .catch(() => setState({ loading: false, error: true, data: null }));
  }, [agentId]);
  useEffect(() => { load(); }, [load]);

  if (state.loading) return <div className="ag-grid" aria-busy="true" aria-label={t("loading")}>{[0, 1, 2, 3].map((i) => <span key={i} className="ag-skel" />)}</div>;
  if (state.error) {
    return (
      <div className="ag-error" role="alert">
        <span>{t("error")}</span>
        <button type="button" className="ag-btn" onClick={load}><RefreshCw size={14} aria-hidden="true" />{t("retry")}</button>
      </div>
    );
  }
  const s = state.data;
  return (
    <div className="ag v2-screen">
      <p className="ag-note">{t("period")}</p>
      <div className="ag-grid">
        <Stat icon={MessagesSquare} label={t("conversations")} value={nf(s.conversations)} hint={t("conversationsHint")} />
        <Stat icon={CheckCircle2} label={t("solved")} value={s.solvedRate === null ? t("noValue") : `${s.solvedRate}%`} hint={t("solvedHint", { solved: nf(s.solved) })} />
        <Stat icon={UserCheck} label={t("handed")} value={nf(s.handed)} hint={t("handedHint")} />
        <Stat icon={CircleDollarSign} label={t("cost")} value={s.cost === null ? t("noPrice") : usd(s.cost)} hint={s.costPerConversation === null ? t("costHint") : t("perConversation", { value: usd(s.costPerConversation) })} />
        <Stat icon={Zap} label={t("calls")} value={nf(s.calls)} hint={t("callsHint")} />
        <Stat icon={AlertTriangle} label={t("errors")} value={nf(s.errors30)} hint={s.errors30 ? t("errorsHint") : t("noErrors")} tone={s.errors30 ? "lost" : undefined} />
      </div>
      {s.calls === 0 ? <p className="ag-note">{t("empty")}</p> : (
        <div className="ag-two">
          <section className="ag-card" aria-labelledby="ag-per-day"><h3 id="ag-per-day" className="ag-h">{t("perDay")}</h3>
            <Bars label={t("perDay")} rows={s.perDay.map((d) => ({ label: `${String(d.day).slice(8, 10)}/${String(d.day).slice(5, 7)}`, value: Number(d.calls || 0) }))} />
          </section>
          <section className="ag-card" aria-labelledby="ag-per-weekday"><h3 id="ag-per-weekday" className="ag-h">{t("perWeekday")}</h3>
            <Bars label={t("perWeekday")} rows={s.byWeekday.map((v, i) => ({ label: WEEK[i], value: v }))} />
          </section>
        </div>
      )}
    </div>
  );
};

export default AnalysesTab;
