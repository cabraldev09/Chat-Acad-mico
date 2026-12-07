import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, ListTodo, Timer } from "lucide-react";

import { Block, DataTable, DayBars, Segment, ShareList, Stat, durationOr, nf, t } from "./parts";

// T03, aba Atividades: as tarefas do CRM com data no período (data = a resposta de GET /painel/atividades)
const Atividades = ({ data, state }) => {
  const d = data || {};
  const totals = d.totals || {};
  const loading = state.loading;
  const nothing = !loading && !state.error && !totals.total;
  const [userMeasure, setUserMeasure] = useState("count");
  const [typeMeasure, setTypeMeasure] = useState("count");
  const measures = [{ value: "count", label: t("act.count") }, { value: "time", label: t("act.time") }];
  const pick = (m) => (m === "time" ? (r) => r.avgDoneSeconds : (r) => r.total);
  const formatOf = (m) => (m === "time" ? durationOr : nf);
  // the time ranks only who has a time (the quickest first would hide the slow ones: the longest first)
  const ranked = (rows, m) => (m === "time" ? rows.filter((r) => r.avgDoneSeconds !== null).sort((a, b) => b.avgDoneSeconds - a.avgDoneSeconds) : rows);
  const cols = [
    { key: "name", label: t("act.col.name") },
    { key: "total", label: t("act.col.total"), num: true, render: (r) => nf(r.total) },
    { key: "open", label: t("act.col.open"), num: true, render: (r) => nf(r.open) },
    { key: "done", label: t("act.col.done"), num: true, render: (r) => nf(r.done) },
    { key: "late", label: t("act.col.late"), num: true, render: (r) => (r.late ? <span className="v2-chip" data-tone="lost"><AlertTriangle size={12} aria-hidden="true" />{nf(r.late)}</span> : "0") },
    { key: "avg", label: t("act.col.avg"), num: true, render: (r) => durationOr(r.avgDoneSeconds) },
  ];
  return (
    <div className="pn-grid">
      <Stat id="act-total" span={4} icon={ListTodo} label={t("act.total")} value={nf(totals.total)} hint={t("act.totalHint")} loading={loading} />
      <Stat id="act-done" span={4} icon={CheckCircle2} label={t("act.done")} value={nf(totals.done)} hint={t("act.doneHint")} loading={loading} />
      <Stat id="act-avg" span={4} icon={Timer} label={t("act.avg")} value={durationOr(totals.avgDoneSeconds)} hint={t("act.avgHint")} loading={loading} />
      <Stat id="act-open" span={6} small icon={Clock} label={t("act.open")} value={nf(totals.open)} hint={t("act.openHint")} loading={loading} />
      <Stat id="act-late" span={6} small icon={AlertTriangle} label={t("act.late")} value={nf(totals.late)} hint={t("act.lateHint")} loading={loading} />

      <Block id="done-by-day" span={12} title={t("act.doneByDay")} hint={t("act.doneByDayHint")} state={state} empty={!loading && !state.error && !(d.doneByDay || []).some((r) => r.done)}>
        <DayBars rows={d.doneByDay || []} pick={(r) => r.done} label={t("act.doneByDay")} />
      </Block>

      <Block id="act-by-user" title={t("act.byUser")} state={state} empty={nothing}
        action={<Segment label={`${t("act.measure")}: ${t("act.byUser")}`} options={measures} value={userMeasure} onChange={setUserMeasure} />}>
        <ShareList rows={ranked(d.byUser || [], userMeasure)} pick={pick(userMeasure)} format={formatOf(userMeasure)} />
      </Block>
      <Block id="act-by-type" title={t("act.byType")} state={state} empty={nothing}
        action={<Segment label={`${t("act.measure")}: ${t("act.byType")}`} options={measures} value={typeMeasure} onChange={setTypeMeasure} />}>
        <ShareList rows={ranked(d.byType || [], typeMeasure)} pick={pick(typeMeasure)} format={formatOf(typeMeasure)} />
      </Block>

      <Block id="act-users" title={t("act.users")} state={state} empty={nothing}>
        <DataTable caption={t("act.users")} columns={cols} rows={d.byUser || []} rowKey={(r) => `u${r.id ?? "none"}`} />
      </Block>
      <Block id="act-types" title={t("act.types")} state={state} empty={nothing}>
        <DataTable caption={t("act.types")} columns={cols} rows={d.byType || []} rowKey={(r) => r.type} />
      </Block>
    </div>
  );
};

export default Atividades;
