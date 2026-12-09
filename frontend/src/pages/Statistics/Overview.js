import React, { useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { brl, minutesText, num, useAnalytics } from "../../components/analytics/kit";
import { useUniversities } from "../../hooks/useUniversities";
import { useChartTheme } from "../../components/charts";
import { ConsultantDrawer } from "../../components/analytics/ConsultantDetail";
import { appTz } from "../../utils/appTime";
import { PRESETS, presetDates, totalsOf, previousOf, consultantsOf, deltaOf, weeklySeries, rankingOf, polosOf } from "./overviewModel";
import "../../styles/overview.css";

// Estatísticas → Visão geral: the lean screen of the management. The period (this month, last month, 90 days) and the polo; six numbers
// with the change against the period before; one chart (enrollments and fee paid per week); the ranking of the consultants (a click opens
// the detail of the person) and the polos. Everything else is in "Mais relatórios".

const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: appTz() });
const pct = (v) => (v === null || v === undefined ? "—" : `${String(Math.round(v * 10) / 10).replace(".", ",")}%`);
const note = (v) => (v === null || v === undefined ? "—" : String(v.toFixed(1)).replace(".", ","));
const minutes = (v) => (v === null || v === undefined ? "—" : minutesText(v));

export const overviewParams = (filter, today = todayIso()) => {
  const d = presetDates(filter.preset, today);
  return { range: "custom", from: d.from, to: d.to, compare: 1, ...(filter.institutionId ? { institutionId: filter.institutionId } : {}) };
};

// the filters of the overview: the period, the polo (only those with consultants the person sees) and the university when there are two or more
export const OverviewFilter = ({ value, onChange }) => {
  const params = useMemo(() => overviewParams(value), [value]);
  const { data } = useAnalytics("/analytics/team", params);
  const polos = ((data && data.polos) || []).slice().sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const universities = useUniversities();
  return (
    <div className="ov-filters">
      <div className="ov-seg" role="group" aria-label="Período">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" aria-pressed={value.preset === p.key} onClick={() => onChange({ ...value, preset: p.key })}>{p.label}</button>
        ))}
      </div>
      {polos.length > 1 && (
        <select className="ov-select" aria-label="Polo" value={value.poloId || ""} onChange={(e) => onChange({ ...value, poloId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Todos os polos</option>
          {polos.map((p) => <option key={p.poloId} value={p.poloId}>{p.name}</option>)}
        </select>
      )}
      {universities.length > 1 && (
        <select className="ov-select" aria-label="Universidade" value={value.institutionId || ""} onChange={(e) => onChange({ ...value, institutionId: e.target.value ? Number(e.target.value) : null, poloId: null })}>
          <option value="">Todas as universidades</option>
          {universities.map((u) => <option key={u.id} value={u.id}>{u.shortName || u.name}</option>)}
        </select>
      )}
    </div>
  );
};

const Delta = ({ now, before, points, lowerIsBetter }) => {
  const d = deltaOf(now, before, points);
  if (d === null) return <span>sem comparação</span>;
  const good = d === 0 ? undefined : (d > 0) !== !!lowerIsBetter ? "1" : "0";
  const text = `${d > 0 ? "+" : ""}${String(d).replace(".", ",")}${points ? " p.p." : "%"}`;
  return <><span className="ov-delta" data-good={good}>{text}</span><span>vs. período anterior</span></>;
};

const Tile = ({ label, value, loading, children }) => (
  <li className="ov-kpi">
    <span className="ov-kpi__label">{label}</span>
    {loading ? <span className="ov-skel" aria-hidden="true" /> : <span className="ov-kpi__value">{value}</span>}
    {!loading && <span className="ov-kpi__foot">{children}</span>}
  </li>
);

export const WeekChart = ({ weeks }) => {
  const t = useChartTheme();
  const axis = { tickLine: false, axisLine: false, tick: { fill: t.axis, fontSize: 11.5 } };
  return (
    <div style={{ height: 240 }} role="img" aria-label={`Matrículas e taxa paga por semana, ${weeks.length} semanas`}>
      <ResponsiveContainer>
        <ComposedChart data={weeks} margin={{ top: 6, right: 0, left: -10, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 4" />
          <XAxis dataKey="label" {...axis} />
          <YAxis yAxisId="n" allowDecimals={false} width={40} {...axis} />
          <YAxis yAxisId="r" orientation="right" width={64} {...axis} tickFormatter={(v) => (v >= 1000 ? `R$ ${Math.round(v / 100) / 10} mil`.replace(".", ",") : `R$ ${v}`)} />
          <Tooltip cursor={{ fill: t.cursor }} formatter={(v, name) => (name === "Taxa paga" ? brl(v) : num(v))} labelFormatter={(l) => `Semana de ${l}`} />
          <Bar yAxisId="n" dataKey="enrollments" name="Matrículas" fill={t.c.brand} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          <Line yAxisId="r" type="monotone" dataKey="feePaid" name="Taxa paga" stroke={t.c.won} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: t.c.won }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

const Overview = ({ filter, today, onPolo }) => {
  const params = useMemo(() => overviewParams(filter, today || todayIso()), [filter, today]);
  const readingParams = useMemo(() => ({ from: params.from, to: params.to, ...(params.institutionId ? { institutionId: params.institutionId } : {}) }), [params]);
  const { data, loading, error, reload } = useAnalytics("/analytics/team", params);
  const readings = useAnalytics("/analytics/reading-coaching", readingParams);
  const [open, setOpen] = useState(null);
  const poloId = filter.poloId || null;

  if (error && !data) {
    return (
      <div className="ov">
        <div className="ov-panel ov-error" role="alert">
          <span style={{ flex: 1, minWidth: 0 }}>Não foi possível carregar as estatísticas agora.</span>
          <button type="button" className="ov-btn" onClick={reload}>Tentar de novo</button>
        </div>
      </div>
    );
  }
  const wait = loading && !data;
  const t = totalsOf(data, poloId);
  const before = previousOf(data, poloId) || {};
  const people = consultantsOf(data, poloId);
  const weeks = weeklySeries(people);
  const ranking = rankingOf(people, readings.data);
  const polos = polosOf(data);
  const estimated = Number(t.monthlyEstimated) || 0;
  const closer = { from: params.from, to: params.to, range: "custom", ...(params.institutionId ? { institutionId: params.institutionId } : {}) };

  return (
    <div className="ov">
      <ul className="ov-strip" aria-label="Números do período">
        <Tile label="Leads novos" loading={wait} value={num(t.newLeads)}><Delta now={t.newLeads} before={before.newLeads} /></Tile>
        <Tile label="Matrículas" loading={wait} value={num(t.enrollments)}><Delta now={t.enrollments} before={before.enrollments} /></Tile>
        <Tile label="Conversão" loading={wait} value={pct(t.conversion)}><Delta now={t.conversion} before={before.conversion} points /></Tile>
        <Tile label="Taxa paga" loading={wait} value={brl(t.feePaid)}><Delta now={t.feePaid} before={before.feePaid} /></Tile>
        <Tile label="Mensalidade contratada" loading={wait} value={brl(t.monthlyContracted)}>
          <Delta now={t.monthlyContracted} before={before.monthlyContracted} />
          {estimated > 0 && <span className="ov-est" title="Matrícula sem proposta: vale a mensalidade do curso">{estimated} {estimated === 1 ? "estimada" : "estimadas"}</span>}
        </Tile>
        <Tile label="1ª resposta" loading={wait} value={minutes(t.firstContactMinutes)}><Delta now={t.firstContactMinutes} before={before.firstContactMinutes} lowerIsBetter /></Tile>
      </ul>

      <section className="ov-panel" aria-busy={wait ? "true" : undefined}>
        <header>
          <div><h2>Matrículas e taxa paga por semana</h2><p>Barras: matrículas. Linha: taxa de matrícula paga, em reais.</p></div>
          <div className="ov-legend" aria-hidden="true"><span><i style={{ background: "var(--c-brand)" }} />Matrículas</span><span><i style={{ background: "var(--c-won)" }} />Taxa paga</span></div>
        </header>
        {wait ? <div className="ov-skel" style={{ height: 240, width: "100%" }} /> : weeks.some((w) => w.enrollments || w.feePaid) ? <WeekChart weeks={weeks} /> : <p className="ov-note">Nenhuma matrícula nem taxa paga no período.</p>}
      </section>

      <div className="ov-two">
        <section className="ov-panel">
          <header><div><h2>Consultores</h2><p>Clique em um nome para ver o resultado, o funil, como trabalha e o que treinar.</p></div></header>
          {wait ? <div className="ov-skel" style={{ height: 160, width: "100%" }} /> : !ranking.length ? <p className="ov-note">Nenhum consultor para mostrar com este filtro.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="ov-table" aria-label="Ranking dos consultores">
                <thead><tr><th>Consultor</th><th>Matrículas</th><th>Conversão</th><th>Taxa paga</th><th>Mensalidade</th><th>1ª resposta</th><th>Nota da IA</th></tr></thead>
                <tbody>
                  {ranking.map((r, i) => (
                    <tr key={r.id} className="ov-row" tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(r.id); } }} aria-label={`Abrir ${r.name}`}>
                      <td data-main="1"><span className="ov-name"><span className="ov-pos">{i + 1}</span>{r.name}</span></td>
                      <td data-label="Matrículas"><b>{num(r.enrollments)}</b></td>
                      <td data-label="Conversão">{pct(r.conversion)}</td>
                      <td data-label="Taxa paga">{brl(r.feePaid)}</td>
                      <td data-label="Mensalidade">{brl(r.monthly)}{r.estimated > 0 && <span className="ov-dim" title={`${r.estimated} sem proposta: mensalidade do curso`}> *</span>}</td>
                      <td data-label="1ª resposta">{minutes(r.firstContact)}</td>
                      <td data-label="Nota da IA" className={r.note === null ? "ov-dim" : undefined}>{note(r.note)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {ranking.some((r) => r.estimated > 0) && <p className="ov-note" style={{ marginTop: 10 }}>* Inclui mensalidade estimada pelo curso, em matrícula sem proposta.</p>}
            </div>
          )}
        </section>
        <section className="ov-panel">
          <header><div><h2>Polos</h2><p>Matrículas e taxa paga. Clique para filtrar.</p></div></header>
          {wait ? <div className="ov-skel" style={{ height: 120, width: "100%" }} /> : !polos.length ? <p className="ov-note">Nenhum polo com consultores.</p> : (
            <ul className="ov-polos">
              {polos.map((p) => (
                <li key={p.id} className="ov-polo">
                  {onPolo ? <button type="button" onClick={() => onPolo(p.id === poloId ? null : p.id)} aria-pressed={p.id === poloId}>{p.name}</button> : <span style={{ fontWeight: 600 }}>{p.name}</span>}
                  <b>{num(p.enrollments)}</b>
                  <small>{brl(p.feePaid)} de taxa, conversão {pct(p.conversion)}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {open && <ConsultantDrawer userId={open} period={closer} onClose={() => setOpen(null)} />}
    </div>
  );
};

export default Overview;
