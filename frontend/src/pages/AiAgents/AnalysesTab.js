import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CircleDollarSign, ClipboardList, MessageSquare, MessagesSquare, RefreshCw, UserCheck, Wrench, Zap } from "lucide-react";

import api from "../../services/api";
import { i18n } from "../../translate/i18n";
import "../../styles/agentes-v2.css";

// Análises: the results of the agent in one place, by period (7 or 30 days), from what the system records (GET /ai-agents/:id/usage and
// /central): conversations it answered, messages it sent, the tools it used (count per tool), the activities in the CRM, the hand-overs to
// the team, the consumption (tokens and US$), the calls to the AI by day and by weekday, and the failures of the last 30 days. Nothing here
// changes the agent.
// There is NO "solved with nobody": the hand-overs recorded are those the agent made (an attendance a person took by hand is not counted), so
// "answered minus hand-overs" would say "solved" where it is not (Auditor 2, PR 453).
export const t = (key, values) => i18n.t(`agentes.analises.${key}`, { ...(values || {}), interpolation: { escapeValue: false } });
const nf = (n) => Number(n || 0).toLocaleString("pt-BR");
const usd = (n) => `US$ ${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const PERIODS = [7, 30];
// the names of the tools, as the editor calls them
export const TOOL_LABEL = {
  buscar_curso: "Buscar cursos", listar_polos: "Listar polos", simular_bolsa: "Estimar bolsa", salvar_lead: "Salvar os dados do lead",
  criar_lead: "Criar lead", atualizar_lead: "Corrigir dados do lead", mover_etapa: "Mover de etapa", criar_tarefa: "Criar tarefa",
  adicionar_nota: "Adicionar nota", colocar_etiqueta: "Colocar etiqueta", tirar_etiqueta: "Tirar etiqueta", agendar_horario: "Marcar ligação, visita ou demonstração",
  encerrar_atendimento: "Encerrar o atendimento",
};
export const toolLabel = (name) => TOOL_LABEL[name] || (String(name || "").startsWith("fluxo_") ? `Fluxo ${String(name).slice(6)}` : String(name || "?"));

// what the screen shows, from the two answers (tested without the screen)
export const summaryOf = (usage, central) => {
  const conversations = Number((usage && usage.conversations) || 0);
  const week = (central && central.week) || {};
  const activity = (usage && usage.activity) || null;
  // the hand-overs of the period; an older server without the activity: the ones of the week of the central
  const handed = activity ? Number(activity.handoffs || 0) : Number(week.handedOver || 0);
  const tools = ((activity && activity.tools) || []).map((t) => ({ tool: t.tool, label: toolLabel(t.tool), count: Number(t.count || 0) }));
  const total = (usage && usage.total) || {};
  const cost = usage && usage.costUsd !== null && usage.costUsd !== undefined ? Number(usage.costUsd) : null;
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  ((usage && usage.perDay) || []).forEach((d) => { const day = new Date(`${d.day}T12:00:00`); if (!Number.isNaN(day.getTime())) byWeekday[day.getDay()] += Number(d.calls || 0); });
  return {
    conversations,
    handed,
    unanswered: Number(week.unanswered || 0),
    cost,
    costPerConversation: cost !== null && conversations ? cost / conversations : null,
    calls: Number(total.calls || 0),
    messages: Number((activity && activity.messages) || 0),
    tools,
    toolUses: tools.reduce((a, t) => a + t.count, 0),
    crmActions: Number((activity && activity.crmActions) || 0),
    tokens: Number(total.input || 0) + Number(total.output || 0),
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
  const [days, setDays] = useState(7);
  const [state, setState] = useState({ loading: true, error: false, data: null });
  const load = useCallback(() => {
    setState({ loading: true, error: false, data: null });
    return Promise.all([api.get(`/ai-agents/${agentId}/usage`, { params: { days } }), api.get(`/ai-agents/${agentId}/central`)])
      .then(([u, c]) => setState({ loading: false, error: false, data: summaryOf(u.data, c.data) }))
      .catch(() => setState({ loading: false, error: true, data: null }));
  }, [agentId, days]);
  useEffect(() => { load(); }, [load]);

  const periods = (
    <div className="ag-head">
      <p className="ag-note">{t("periodOf", { days })}</p>
      <div className="ag-seg" role="group" aria-label={t("periodLabel")}>
        {PERIODS.map((d) => <button key={d} type="button" className="ag-btn" aria-pressed={days === d} onClick={() => setDays(d)}>{t("days", { days: d })}</button>)}
      </div>
    </div>
  );
  if (state.loading) return <div className="ag v2-screen">{periods}<div className="ag-grid" aria-busy="true" aria-label={t("loading")}>{[0, 1, 2, 3].map((i) => <span key={i} className="ag-skel" />)}</div></div>;
  if (state.error) {
    return (
      <div className="ag v2-screen">
        {periods}
        <div className="ag-error" role="alert">
          <span>{t("error")}</span>
          <button type="button" className="ag-btn" onClick={load}><RefreshCw size={14} aria-hidden="true" />{t("retry")}</button>
        </div>
      </div>
    );
  }
  const s = state.data;
  return (
    <div className="ag v2-screen">
      {periods}
      <div className="ag-grid">
        <Stat icon={MessagesSquare} label={t("conversations")} value={nf(s.conversations)} hint={t("conversationsHint")} />
        <Stat icon={MessageSquare} label={t("messages")} value={nf(s.messages)} hint={t("messagesHint")} />
        <Stat icon={Wrench} label={t("toolUses")} value={nf(s.toolUses)} hint={t("toolUsesHint")} />
        <Stat icon={ClipboardList} label={t("crmActions")} value={nf(s.crmActions)} hint={t("crmActionsHint")} />
        <Stat icon={UserCheck} label={t("handed")} value={nf(s.handed)} hint={t("handedHint")} />
        <Stat icon={CircleDollarSign} label={t("cost")} value={s.cost === null ? t("noPrice") : usd(s.cost)} hint={[t("tokens", { value: nf(s.tokens) }), s.costPerConversation === null ? t("costHint") : t("perConversation", { value: usd(s.costPerConversation) })].join(" · ")} />
        <Stat icon={Zap} label={t("calls")} value={nf(s.calls)} hint={t("callsHint")} />
        <Stat icon={AlertTriangle} label={t("errors")} value={nf(s.errors30)} hint={s.errors30 ? t("errorsHint") : t("noErrors")} tone={s.errors30 ? "lost" : undefined} />
      </div>
      <section className="ag-card" aria-labelledby="ag-tools"><h3 id="ag-tools" className="ag-h">{t("toolsTitle")}</h3>
        {s.tools.length ? (
          <ul className="ag-list">{s.tools.map((x) => <li key={x.tool}><span>{x.label}</span><span>{nf(x.count)}</span></li>)}</ul>
        ) : <p className="ag-note">{t("noTools")}</p>}
      </section>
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
