import React, { useContext, useMemo, useState } from "react";
import { Redirect, useLocation } from "react-router-dom";

import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import { brl, fmt, minutesText, num, periodParams, useAnalytics } from "../../components/analytics/kit";
import { useUniversities } from "../../hooks/useUniversities";
import { BarsChart } from "../../components/charts";
import { ConsultantDrawer } from "../../components/analytics/ConsultantDetail";
import PoloProgress from "../../components/analytics/PoloProgress";
import { TeamReadingCoaching } from "../../components/analytics/ReadingCoaching";
import { FoldCard, SectionCard, StatTable, StatsPage } from "../../components/analytics/StatsPage";
import { COMMERCIAL_ABAS } from "../../components/StatsHub";
import StatTile from "../../components/ui/StatTile";
import FilterBar from "../../components/ui/FilterBar";
import { appTz } from "../../utils/appTime";
import { WeekChart, overviewParams } from "./Overview";
import { PRESETS, presetDates, totalsOf, previousOf, consultantsOf, deltaOf, weeklySeries, rankingOf, polosOf } from "./overviewModel";
import { Commercial, Consultants, Now, PolosAndGoals, ProcessByConsultant, Results, Training, teamSeries } from "./blocks";
import Sends from "./Sends";
import WinLoss from "./WinLoss";

// Estatísticas, the new screens (ui_v2_stats, T06): Visão geral and Comercial with the same skeleton of every statistics screen
// (components/analytics/StatsPage.js). The numbers come from the same routes of the screens of always (/analytics/team, /analytics/
// reading-coaching, /analytics/commercial...): only the arrangement changes. The old tabs (?aba=) open the section of the same name.

const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: appTz() });
const pct = (v) => (v === null || v === undefined ? "—" : `${String(Math.round(v * 10) / 10).replace(".", ",")}%`);
const note = (v) => (v === null || v === undefined ? "—" : String(v.toFixed(1)).replace(".", ","));
const minutes = (v) => (v === null || v === undefined ? "—" : minutesText(v));

// ---------------------------------------------------------------- Visão geral
const OverviewFilterBar = ({ value, onChange, polos }) => {
  const universities = useUniversities();
  return (
    <FilterBar polos={polos.map((p) => ({ id: p.poloId, name: p.name }))} polo={value.poloId} onPolo={(poloId) => onChange({ ...value, poloId })}>
      <div className="gv-seg" role="group" aria-label="Período">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" aria-pressed={value.preset === p.key} onClick={() => onChange({ ...value, preset: p.key })}>{p.label}</button>
        ))}
      </div>
      {universities.length > 1 && (
        <select className="ui-filterbar__select" aria-label="Universidade" value={value.institutionId || ""} onChange={(e) => { const v = e.target.value; onChange({ ...value, institutionId: v ? Number(v) : null, poloId: null }); }}>
          <option value="">Todas as universidades</option>
          {universities.map((u) => <option key={u.id} value={u.id}>{u.shortName || u.name}</option>)}
        </select>
      )}
    </FilterBar>
  );
};

const MORE = [
  ["resultado", "Resultado do período", "As quatro frentes lado a lado, com a conversão de cada uma em matrícula."],
  ["agora", "Agora", "Quem está trabalhando e o que precisa da sua atenção."],
  ["metas", "Progresso dos polos", "As metas do semestre de cada polo."],
  ["comercial-periodo", "Comercial do período", "Onde os leads param, objeções, cidades e o processo."],
];

export const OverviewV2 = ({ openMore = false, today }) => {
  const [filter, setFilter] = useState({ preset: "month", poloId: null, institutionId: null });
  const params = useMemo(() => overviewParams(filter, today || todayIso()), [filter, today]);
  const readingParams = useMemo(() => ({ from: params.from, to: params.to, ...(params.institutionId ? { institutionId: params.institutionId } : {}) }), [params]);
  const { data, loading, error, reload } = useAnalytics("/analytics/team", params);
  const readings = useAnalytics("/analytics/reading-coaching", readingParams);
  const [open, setOpen] = useState(null);
  const poloId = filter.poloId || null;
  const wait = loading && !data;
  const failed = !!error && !data;
  const t = totalsOf(data, poloId);
  const before = previousOf(data, poloId) || {};
  const people = consultantsOf(data, poloId);
  const weeks = weeklySeries(people);
  const ranking = rankingOf(people, readings.data);
  const polos = polosOf(data);
  const estimated = Number(t.monthlyEstimated) || 0;
  const closer = { from: params.from, to: params.to, range: "custom", ...(params.institutionId ? { institutionId: params.institutionId } : {}) };
  // the period of "Mais relatórios": the same two dates of the filter
  const d = presetDates(filter.preset, today || todayIso());
  const morePeriod = { range: "custom", from: d.from, to: d.to, ...(filter.institutionId ? { institutionId: filter.institutionId } : {}) };
  const moreParams = periodParams(morePeriod);
  const tile = (label, value, now, prev, extra = {}) => <StatTile key={label} label={label} value={value} loading={wait} delta={deltaOf(now, prev, extra.points)} deltaSuffix={extra.points ? " p.p." : "%"} upIsGood={!extra.lower} hint={extra.hint} />;
  return (
    <StatsPage title="Estatísticas" description="Matrículas, taxa paga e mensalidade do período, e quem trouxe cada uma."
      filter={<OverviewFilterBar value={filter} onChange={setFilter} polos={((data && data.polos) || []).slice().sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))} />}
      tiles={failed ? null : [
        tile("Leads novos", num(t.newLeads), t.newLeads, before.newLeads),
        tile("Matrículas", num(t.enrollments), t.enrollments, before.enrollments),
        tile("Conversão", pct(t.conversion), t.conversion, before.conversion, { points: true }),
        tile("Taxa paga", brl(t.feePaid), t.feePaid, before.feePaid),
        tile("Mensalidade contratada", brl(t.monthlyContracted), t.monthlyContracted, before.monthlyContracted, { hint: estimated > 0 ? `${estimated} ${estimated === 1 ? "estimada" : "estimadas"} pelo curso` : undefined }),
        tile("1ª resposta", minutes(t.firstContactMinutes), t.firstContactMinutes, before.firstContactMinutes, { lower: true }),
      ]}
      chart={failed ? <SectionCard title="Números do período" error="Não foi possível carregar as estatísticas agora." onRetry={reload} /> : (
        <SectionCard title="Matrículas e taxa paga por semana" description="Barras: matrículas. Linha: taxa de matrícula paga, em reais."
          action={<span className="ui-legend" aria-hidden="true"><span><i style={{ background: "var(--brand)" }} />Matrículas</span><span><i style={{ background: "var(--c-won)" }} />Taxa paga</span></span>}
          loading={wait} empty={!wait && !weeks.some((w) => w.enrollments || w.feePaid)} emptyTitle="Nenhuma matrícula nem taxa paga no período.">
          <WeekChart weeks={weeks} />
        </SectionCard>
      )}
    >
      {!failed && (
        <div className="ui-stats-two">
          <SectionCard title="Consultores" description="Toque em um nome para ver o resultado, o funil, como trabalha e o que treinar."
            loading={wait} empty={!wait && !ranking.length} emptyTitle="Nenhum consultor para mostrar com este filtro.">
            <StatTable label="Ranking dos consultores" onRow={(r) => setOpen(r.id)} rowLabel={(r) => `Abrir ${r.plain}`}
              cols={[{ key: "name", label: "Consultor" }, { key: "enrollments", label: "Matrículas", right: true }, { key: "conversion", label: "Conversão", right: true }, { key: "feePaid", label: "Taxa paga", right: true }, { key: "monthly", label: "Mensalidade", right: true }, { key: "first", label: "1ª resposta", right: true }, { key: "note", label: "Nota da IA", right: true }]}
              rows={ranking.map((r, i) => ({ key: r.id, id: r.id, plain: r.name, name: <span style={{ fontWeight: 600 }}>{i + 1}. {r.name}</span>, enrollments: <b>{num(r.enrollments)}</b>, conversion: pct(r.conversion), feePaid: brl(r.feePaid), monthly: <>{brl(r.monthly)}{r.estimated > 0 ? " *" : ""}</>, first: minutes(r.firstContact), note: note(r.note) }))} />
            {ranking.some((r) => r.estimated > 0) ? <p className="ui-section-card__desc">* Inclui mensalidade estimada pelo curso, em matrícula sem proposta.</p> : null}
          </SectionCard>
          <SectionCard title="Polos" description="Matrículas e taxa paga de cada polo. Toque em um polo para filtrar."
            loading={wait} empty={!wait && !polos.length} emptyTitle="Nenhum polo com consultores.">
            <StatTable label="Polos" onRow={(p) => setFilter((f) => ({ ...f, poloId: p.id === poloId ? null : p.id }))} rowLabel={(p) => `Filtrar por ${p.plain}`}
              cols={[{ key: "name", label: "Polo" }, { key: "enrollments", label: "Matrículas", right: true }, { key: "feePaid", label: "Taxa paga", right: true }, { key: "conversion", label: "Conversão", right: true }]}
              rows={polos.map((p) => ({ key: p.id, id: p.id, plain: p.name, name: <span style={{ fontWeight: 600 }}>{p.name}{p.id === poloId ? " (filtrado)" : ""}</span>, enrollments: <b>{num(p.enrollments)}</b>, feePaid: brl(p.feePaid), conversion: pct(p.conversion) }))} />
          </SectionCard>
        </div>
      )}
      <h2 className="ui-section-card__title" id="mais-relatorios" style={{ fontSize: 17, margin: "8px 0 0" }}>Mais relatórios</h2>
      {MORE.map(([id, title, text], i) => (
        <FoldCard key={id} id={id} title={title} description={text} open={openMore && i === 0}>
          {id === "resultado" && <Results params={moreParams} period={morePeriod} />}
          {id === "agora" && <Now params={moreParams} />}
          {id === "metas" && <PoloProgress title="Metas dos polos no semestre" />}
          {id === "comercial-periodo" && <Commercial params={moreParams} />}
        </FoldCard>
      ))}
      <p className="ui-section-card__desc" style={{ margin: 0 }}>O atendimento (conversas, fila e tempos) está em Atendimento, no alto da página.</p>
      {open && <ConsultantDrawer userId={open} period={closer} onClose={() => setOpen(null)} />}
    </StatsPage>
  );
};

// ---------------------------------------------------------------- Comercial
const SECTIONS = [
  ["consultores", "Consultores", "Cada consultor no período: conversas, matrículas, resposta, o processo e o que cada um vende."],
  ["funil", "Funil", "Win-Loss por etapa: quantos leads entram, avançam e se perdem em cada etapa, e quanto tempo ficam nela."],
  ["polos", "Polos e metas", "As metas do semestre, os números de cada polo e os horários e metas diárias da equipe."],
  ["treinamento", "Treinamento", "O que cada consultor pulou do processo, a leitura das conversas e o que a revisão diária da IA encontrou."],
  ["disparos", "Disparos", "Os pedidos de liberação de disparos e o que cada pessoa enviou e gastou com a Meta e a IA."],
];

export const CommercialV2 = ({ section, initialPeriod }) => {
  const [period, setPeriod] = useState(initialPeriod || { range: "month" });
  const params = useMemo(() => periodParams(period), [period]);
  const compare = useMemo(() => ({ ...params, compare: 1 }), [params]);
  const { data, loading, error, reload } = useAnalytics("/analytics/team", compare);
  const wait = loading && !data;
  const failed = !!error && !data;
  const t = (data && data.totals) || {};
  const before = (data && data.previous && data.previous.totals) || {};
  const days = teamSeries(data && data.consultants).map((x) => ({ ...x, name: `${x.day.slice(8, 10)}/${x.day.slice(5, 7)}` }));
  const tile = (label, value, now, prev, extra = {}) => <StatTile key={label} label={label} value={value} loading={wait} delta={deltaOf(now, prev, extra.points)} deltaSuffix={extra.points ? " p.p." : "%"} upIsGood={!extra.lower} hint={extra.hint} />;
  return (
    <StatsPage title="Comercial" description="A equipe comercial no período: resultado, funil, consultores, polos, treinamento e disparos."
      filter={<FilterBar period={period} onPeriod={setPeriod} />}
      tiles={failed ? null : [
        tile("Matrículas", num(t.enrollments), t.enrollments, before.enrollments),
        tile("Conversão", fmt(t.conversion, "percent"), t.conversion, before.conversion, { points: true, hint: "Matrículas sobre os leads trabalhados" }),
        tile("Leads trabalhados", num(t.leadsWorked), t.leadsWorked, before.leadsWorked, { hint: `${num(t.reactivated)} conversas retomadas` }),
        tile("Propostas enviadas", num(t.proposalsSent), t.proposalsSent, before.proposalsSent, { hint: `${num(t.proposalsViewed)} abertas pelo candidato` }),
        tile("Primeiro contato", t.firstContactMinutes === null || t.firstContactMinutes === undefined ? "—" : minutesText(t.firstContactMinutes), t.firstContactMinutes, before.firstContactMinutes, { lower: true, hint: "Média em horário comercial. Ideal: até 15 min" }),
        tile("Tarefas atrasadas", num(t.tasksOverdue), t.tasksOverdue, before.tasksOverdue, { lower: true, hint: `${num(t.tasksOpen)} abertas no total` }),
      ]}
      chart={failed ? <SectionCard title="Números do período" error="Não foi possível carregar os números do comercial agora." onRetry={reload} /> : (
        <SectionCard title="Matrículas e conversas por dia" description="A equipe toda, dia a dia, no período escolhido."
          loading={wait} empty={!wait && !days.some((x) => x.enrollments || x.attendances)} emptyTitle="Nenhuma conversa nem matrícula no período.">
          <BarsChart data={days} keys={[["enrollments", "Matrículas", "brand"], ["attendances", "Conversas atendidas", "leads"]]} height={240} />
        </SectionCard>
      )}
    >
      <FoldCard id="comercial" title="Onde os leads param" description="Etapas, objeções, motivos de perda, cidades e o processo de vendas." open={section === "comercial"}>
        <Commercial params={params} />
      </FoldCard>
      {SECTIONS.map(([id, title, text]) => (
        <FoldCard key={id} id={id} title={title} description={text} open={section === id}>
          {id === "consultores" && <Consultants params={params} />}
          {id === "funil" && <WinLoss params={params} />}
          {id === "polos" && <PolosAndGoals params={params} period={period} />}
          {id === "treinamento" && <><ProcessByConsultant params={params} /><TeamReadingCoaching params={params} /><Training params={params} /></>}
          {id === "disparos" && <Sends params={params} />}
        </FoldCard>
      ))}
    </StatsPage>
  );
};

// ---------------------------------------------------------------- the page
export default function StatsV2() {
  const { search } = useLocation();
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  const tutor = !!user && ["tutor", "academico"].includes(user.role);
  const aba = new URLSearchParams(search).get("aba") || "geral";
  // the period can come in the address (the "Ver por consultor" of the Painel do CRM)
  const initialPeriod = useMemo(() => {
    const q = new URLSearchParams(search);
    const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "");
    return day(q.get("from")) ? { range: "custom", from: day(q.get("from")), to: day(q.get("to")) || day(q.get("from")) } : null;
  }, [search]);
  if (tutor) return <Redirect to="/estatisticas/tutoria" />;
  // a consultant has their own place (Meu desempenho); the statistics of the team are the management's
  if (!manager) return <Redirect to="/meu-desempenho" />;
  if (COMMERCIAL_ABAS.includes(aba)) return <CommercialV2 key="comercial" section={aba} initialPeriod={initialPeriod} />;
  return <OverviewV2 key="geral" openMore={aba === "mais"} />;
}
