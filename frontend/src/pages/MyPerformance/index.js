import React, { useContext, useMemo, useState } from "react";
import { useHistory } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { AlertTriangle, Check, CheckCircle2, RefreshCw, X } from "lucide-react";
import { AuthContext } from "../../context/Auth/AuthContext";
import { clearFollowUp, closeTicket, dismissInsight, dismissReply, finishTask } from "../../utils/quickActions";

import { PeriodPicker, fmt, minutesText, num, periodParams, useAnalytics, useKit } from "../../components/analytics/kit";
import { BoardHead, CompareStat, CountStat, EmptyNote, Funnel, GlowPanel, GlowStat, Person, PriorityList, SectionTitle, rangeText } from "../../components/peak";
import { PaceRing } from "../../components/analytics/PoloProgress";
import { MyReadingCoaching } from "../../components/analytics/ReadingCoaching";
import { DetailBlocks } from "../../components/analytics/ConsultantDetail";
import "../../styles/dash.css";
import { appTz } from "../../utils/appTime";
import useUiV2 from "../../hooks/useUiV2";
import { SectionCard, StatsPage } from "../../components/analytics/StatsPage";
import StatTile from "../../components/ui/StatTile";
import FilterBar from "../../components/ui/FilterBar";
import { BarsChart } from "../../components/charts";

// Meu desempenho: the consultant's own place. Only their numbers (the server reads who is logged in, never a choice of the screen):
// the results of the period with the line over the days, the goal, the place among the consultants, what to do now, the leads and
// the orientation from the daily review. The management has Estatísticas with the whole team.

const when = (v) => { try { return format(parseISO(v), "dd/MM HH:mm"); } catch (e) { return ""; } };
// change against the period before, in percent (points for a rate); null when there is nothing to compare
const change = (now, before, points) => {
  if (before === null || before === undefined || now === null || now === undefined) return null;
  if (points) return Math.round((now - before) * 10) / 10;
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
};
const SERIES = [
  { key: "enrollments", title: "Matrículas", unit: "matrículas" },
  { key: "attendances", title: "Conversas atendidas", unit: "conversas" },
  { key: "peopleContacted", title: "Pessoas contatadas", unit: "pessoas" },
  { key: "messagesSent", title: "Mensagens enviadas", unit: "mensagens" },
];

const RESULTS = [
  ["leadsWorked", "Leads trabalhados"],
  ["proposalsSent", "Propostas enviadas"],
  ["gradesSent", "Grades enviadas"],
  ["messagesSent", "Mensagens enviadas"],
];

const Section = ({ title, hint, children, action }) => (
  <section style={{ marginTop: 28, minWidth: 0 }}>
    <SectionTitle title={title} hint={hint} action={action} />
    {children}
  </section>
);


const MyPerformance = () => {
  const c = useKit();
  // ui_v2_stats (on by default): the same numbers in the skeleton of the statistics (T06); off, the screen of always
  const v2 = useUiV2("stats");
  const history = useHistory();
  const [period, setPeriod] = useState({ range: "month", from: "", to: "" });
  const params = useMemo(() => periodParams(period), [period]);
  const ready = period.range !== "custom" || (period.from && period.to);
  const { data, loading, error, reload } = useAnalytics("/analytics/me/overview", params, !!ready);
  const go = (link) => history.push(link);
  const { user } = useContext(AuthContext);
  // what was concluded or cleared here leaves the list at once (the counts come back from the server right after)
  const [gone, setGone] = useState(() => new Set());
  const hide = (key, on) => setGone((g) => { const n = new Set(g); if (on) n.add(key); else n.delete(key); return n; });
  const act = async (key, action) => {
    hide(key, true);
    const ok = await action(() => { hide(key, false); reload(); });
    if (!ok) hide(key, false);
    else reload();
  };
  const head = (
    <div style={{ marginBottom: 20 }}>
      <BoardHead title="Meu desempenho" sub="Os seus resultados, a sua meta, o que fazer agora e os seus leads. Só você vê estes números.">
        <PeriodPicker value={period} onChange={setPeriod} />
      </BoardHead>
    </div>
  );

  if (!data && v2) {
    return (
      <StatsPage nav={false} title="Meu desempenho" description="Os seus resultados, a sua meta, o que fazer agora e os seus leads. Só você vê estes números."
        filter={<FilterBar label="Período"><PeriodPicker value={period} onChange={setPeriod} /></FilterBar>}
        tiles={!ready || (error && !loading) ? null : SERIES.slice(0, 3).map((k) => <StatTile key={k.key} label={k.title} loading />)}>
        {!ready ? <SectionCard empty emptyTitle="Escolha as duas datas do período." />
          : error && !loading ? <SectionCard title="Meu desempenho" error="Não foi possível carregar o seu desempenho agora." onRetry={reload} />
            : <SectionCard title="Minha meta" loading />}
      </StatsPage>
    );
  }

  if (!data) {
    return (
      <div className={`${c.page} dash-scope gv-plain`}>
        {head}
        {!ready ? (
          <EmptyNote>Escolha as duas datas do período.</EmptyNote>
        ) : loading && !error ? (
          <div className="gv-board" aria-busy="true" aria-label="Carregando os seus resultados">
            {SERIES.slice(0, 3).map((k) => <CompareStat key={k.key} id={k.key} title={k.title} loading now={0} before={null} />)}
          </div>
        ) : (
          <div className="gv-card" role="alert" style={{ flexDirection: "row", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <AlertTriangle size={16} color="#b45309" /><span style={{ flex: 1, minWidth: 0 }}>Não foi possível carregar o seu desempenho agora.</span>
            <button type="button" className={c.btn} onClick={reload}><RefreshCw size={13} style={{ verticalAlign: -2 }} /> Tentar de novo</button>
          </div>
        )}
      </div>
    );
  }

  const r = data.results || { now: {}, before: null };
  const before = r.before || null;
  const targets = data.targets || {};
  const leads = data.leads || { stages: [], open: 0, waiting: 0, stale: 0 };
  const todo = data.insights || [];
  const coaching = data.coaching;
  // the steps of the sales process the person's conversations skipped (only the ones that happened)
  const process = data.process || { conversations: 0, steps: [] };
  const skippedSteps = (process.steps || []).filter((st) => st.skipped > 0);
  const series = data.series || [];
  const badge = rangeText(period);
  // what was done today is the last day of the series, when the period reaches today
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: appTz() });
  const today = series.find((d) => d.day === todayKey);
  const goals = data.goals || [];
  const main = goals[0];
  // the funnel by who is in a stage or beyond it; the number written is who is in the stage today
  const stages = leads.stages || [];
  const funnel = stages.map((s, i) => ({ key: s.id ?? s.name, name: s.name, value: Number(s.n) || 0, reach: stages.slice(i).reduce((a, x) => a + (Number(x.n) || 0), 0) }));
  const dayGoal = (done, target) => (target > 0 ? `${num(done)} de ${num(target)} da meta do dia` : undefined);
  const waitingReply = (data.focus.conversations || []).filter((v) => !gone.has(`r${v.ticketId}`));
  const dueToday = [...(data.focus.tasks || []).map((k) => ({ key: `t${k.id}`, title: k.title, sub: k.leadName, right: k.overdue ? "atrasada" : when(k.dueAt).slice(-5), bad: k.overdue, link: k.link,
      done: k.leadId ? () => act(`t${k.id}`, (undone) => finishTask(k.leadId, k.id, undone)) : null, doneLabel: "Concluir" })),
    ...(data.focus.followUps || []).map((l) => ({ key: `f${l.leadId}`, title: l.name, sub: "Retorno marcado", right: when(l.at), link: l.link,
      done: () => act(`f${l.leadId}`, (undone) => clearFollowUp(l.leadId, l.at, undone)), doneLabel: "Limpar" }))].filter((k) => !gone.has(k.key));
  const todoShown = todo.filter((it) => !gone.has(`i${it.key}`));

  if (v2) {
    const tile = (key, label, now, prevValue, unit, extra = {}) => (
      <StatTile key={key} id={key} label={label} value={unit === "minutes" && now !== null && now !== undefined ? minutesText(now) : fmt(now, unit)}
        delta={extra.noCompare || !before ? null : change(now, prevValue, unit === "percent")} deltaSuffix={unit === "percent" ? " p.p." : "%"} previousLabel={`em relação ao período anterior (${badge})`} />
    );
    const chartDays = series.map((x) => ({ ...x, name: `${String(x.day).slice(8, 10)}/${String(x.day).slice(5, 7)}` }));
    const mainPct = main ? (main.mine.pct ?? (main.mine.target ? (main.mine.done / main.mine.target) * 100 : 0)) : 0;
    return (
      <StatsPage nav={false} title="Meu desempenho" description="Os seus resultados, a sua meta, o que fazer agora e os seus leads. Só você vê estes números." busy={loading}
        filter={<FilterBar label="Período"><PeriodPicker value={period} onChange={setPeriod} /></FilterBar>}
        tiles={[
          ...SERIES.slice(0, 3).map((k) => tile(k.key, k.title, Number(r.now[k.key]) || 0, before ? before[k.key] : null)),
          ...RESULTS.map(([key, label]) => tile(key, label, r.now[key], before ? before[key] : null, undefined, { noCompare: key === "gradesSent" })),
        ]}
        top={(
          <SectionCard id="goal" title={main ? (main.title || "Minha meta") : "Minha meta"}
            description={main ? (main.mine.reached ? "Meta batida no período." : `${num(main.daysLeft)} dias restantes`) : undefined}
            empty={!main} emptyTitle="Você ainda não está em nenhuma meta ativa." emptyText="As metas de cada polo e consultor ficam em Metas, no menu.">
            {main ? (
              <div className="mp-goal">
                <PaceRing pct={mainPct} color="var(--brand)" size={96} stroke={9} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="mp-goal__num">{num(main.mine.done)}<small> / {num(main.mine.target)}</small></div>
                  <div className="mp-goal__sub">{main.mine.reached ? "Você bateu a meta do período." : `Faltam ${num(main.mine.missing)}${main.mine.pace ? ` · ${String(main.mine.pace).replace(".", ",")} por dia para chegar lá` : ""}`}</div>
                  {goals.slice(1).map((g) => (
                    <div key={g.id} className="mp-goal__row"><span>{g.title}</span><b>{num(g.mine.done)} / {num(g.mine.target)}</b></div>
                  ))}
                </div>
              </div>
            ) : null}
          </SectionCard>
        )}
        chart={(
          <SectionCard id="days" title="Dia a dia" description="Matrículas e conversas atendidas em cada dia do período." empty={!chartDays.some((x) => x.enrollments || x.attendances)} emptyTitle="Nada no período ainda.">
            <BarsChart data={chartDays} keys={[["enrollments", "Matrículas", "brand"], ["attendances", "Conversas atendidas", "leads"]]} height={220} />
          </SectionCard>
        )}>
          <SectionCard id="funnel" title={`Meu funil (${num(leads.open)} em andamento)`} description="Os seus leads em cada etapa do funil hoje."
            action={<button type="button" className="ui-btn" onClick={() => go("/crm")}>Abrir meu funil</button>}>
            <div style={{ display: "grid", gap: 12 }}>
              {(leads.waiting > 0 || leads.stale > 0) && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {leads.waiting > 0 && <button type="button" className="gv-tag" data-tone="bad" style={{ border: 0, cursor: "pointer", font: "inherit", fontSize: 12.5, fontWeight: 650, padding: "5px 12px" }} onClick={() => go("/crm")}>{num(leads.waiting)} sem primeiro contato</button>}
                  {leads.stale > 0 && <button type="button" className="gv-tag" data-tone="warn" style={{ border: 0, cursor: "pointer", font: "inherit", fontSize: 12.5, fontWeight: 650, padding: "5px 12px" }} onClick={() => go("/crm?followUp=overdue")}>{num(leads.stale)} esfriando</button>}
                </div>
              )}
              {funnel.some((s) => s.value > 0)
                ? <Funnel steps={funnel} onStep={() => go("/crm")} valueHint="Leads nesta etapa agora" footer="O número é quem está em cada etapa agora; a porcentagem, quem está nela ou adiante." />
                : <EmptyNote>Nenhum lead em andamento com você.</EmptyNote>}
            </div>
          </SectionCard>
        <SectionCard id="train" title="O que treinar" description="Onde você perde leads comparado com a média da equipe, o que faltou do processo e as orientações da revisão das conversas.">
          <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
            {data.detail && <DetailBlocks data={data} blocks={["result", "funnel", "train"]} />}
            <div className="pk-grid-wide">
              <GlowPanel id="tips" title="Pelos seus números">
                {(data.tips || []).length === 0 ? <EmptyNote>Nada fora da média da equipe no período. Continue assim.</EmptyNote>
                  : <ul className="gv-notes">{(data.tips || []).map((x) => <li key={x}>{x}</li>)}</ul>}
              </GlowPanel>
              <GlowPanel id="coaching" title="Da revisão das suas conversas" sub="A IA lê as conversas do dia, sem dados pessoais, e só mostra o que se repete.">
                {!coaching || (!coaching.items.length && !(coaching.strengths || []).length) ? <EmptyNote>Ainda não há conversas suas revisadas no período.</EmptyNote> : (
                  <>
                    <ul className="gv-notes">{coaching.items.map((it) => <li key={`${it.kind}-${it.key}`}>{it.text}</li>)}</ul>
                    {(coaching.strengths || []).length > 0 && <div className="gv-cap" style={{ marginTop: 10 }}>Pontos fortes: {coaching.strengths.join(", ")}</div>}
                  </>
                )}
              </GlowPanel>
              <GlowPanel id="process" title="O que faltou do processo de vendas" sub="Uma etapa que ficou para trás enquanto a conversa avançou (sem IA).">
                {!process.conversations ? <EmptyNote>Ainda não há conversas suas com o processo no período.</EmptyNote>
                  : skippedSteps.length === 0 ? <EmptyNote>{`Nenhuma etapa pulada nas ${num(process.conversations)} conversas do período.`}</EmptyNote> : (
                    <ul className="gv-notes">
                      {skippedSteps.map((st) => <li key={st.key}><strong>{st.label}</strong>{`: faltou em ${num(st.skipped)} de ${num(process.conversations)} ${process.conversations === 1 ? "conversa" : "conversas"} (${fmt(st.share, "percent")})`}</li>)}
                    </ul>
                  )}
              </GlowPanel>
            </div>
          </div>
        </SectionCard>
        <SectionCard id="now" title="O que fazer agora" description="Os pontos que dependem de você, do mais urgente ao menos.">
          {todoShown.length ? <PriorityList items={todoShown.map((it) => ({ key: it.key, tone: it.tone, title: it.title, detail: it.detail, onClick: it.link ? () => go(it.link) : undefined,
            onDismiss: () => act(`i${it.key}`, (undone) => dismissInsight(it.key, undone)) }))} /> : <EmptyNote>Tudo em dia. Nenhum ponto pedindo atenção agora.</EmptyNote>}
        </SectionCard>
        <div className="ui-stats-two">
          <SectionCard id="reply" title={`Responder agora (${num(Math.max(0, Number(data.metrics.pendingReply || 0) - (data.focus.conversations || []).filter((v) => gone.has(`r${v.ticketId}`)).length))})`} description="Leads em negociação que escreveram por último nos últimos 7 dias."
            empty={waitingReply.length === 0} emptyTitle="Ninguém esperando resposta sua.">
            <div className="gv-rowlist">
              {waitingReply.slice(0, 5).map((v) => (
                <div key={v.ticketId} className="gv-act-row">
                  <button type="button" className="gv-item gv-item-btn" onClick={() => go(v.link)}>
                    <Person name={v.name} size={32} />
                    <span className="gv-item-main"><b>{v.name}</b>{v.lastMessage ? <small className="gv-clip">{v.lastMessage}</small> : null}</span>
                    <span className="gv-cap">{when(v.at)}</span>
                  </button>
                  <span className="gv-acts">
                    <button type="button" className="gv-act" title="Não precisa responder (um ok, um obrigado). Volta se o cliente escrever de novo." onClick={() => act(`r${v.ticketId}`, (undone) => dismissReply(v.ticketId, undone))}><Check size={14} />Já resolvido</button>
                    <button type="button" className="gv-act" title="Encerra o atendimento. Se o cliente escrever de novo, a conversa reabre." onClick={() => act(`r${v.ticketId}`, (undone) => closeTicket(v.ticketId, user && user.id, undone))}><X size={14} />Finalizar</button>
                  </span>
                </div>
              ))}
            </div>
          </SectionCard>
          <SectionCard id="due" title={`Tarefas e retornos de hoje (${num(dueToday.length)})`} description="Tarefas que vencem hoje ou já venceram e retornos marcados para hoje."
            empty={dueToday.length === 0} emptyTitle="Nada vencendo hoje.">
            <div className="gv-rowlist">
              {dueToday.slice(0, 8).map((k) => (
                <div key={k.key} className="gv-act-row">
                  <button type="button" className="gv-item gv-item-btn" onClick={() => go(k.link)}>
                    <span className="gv-item-main"><b>{k.title}</b>{k.sub ? <small>{k.sub}</small> : null}</span>
                    {k.bad ? <span className="gv-tag" data-tone="bad">atrasada</span> : <span className="gv-cap">{k.right}</span>}
                  </button>
                  {k.done && <span className="gv-acts"><button type="button" className="gv-act" onClick={k.done}><CheckCircle2 size={14} />{k.doneLabel}</button></span>}
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
        {today && (
          <SectionCard id="today" title="Hoje" description="O que você fez desde a meia-noite.">
            <div className="ui-stat-grid">
              <StatTile id="today-attendances" label="Conversas atendidas" value={today.attendances} hint={dayGoal(today.attendances, targets.dailyAttendances)} />
              <StatTile id="today-messages" label="Mensagens enviadas" value={today.messagesSent} hint={dayGoal(today.messagesSent, targets.dailyMessages)} />
              <StatTile id="today-people" label="Pessoas contatadas" value={today.peopleContacted} />
              <StatTile id="today-enrollments" label="Matrículas" value={today.enrollments} />
            </div>
          </SectionCard>
        )}
        <MyReadingCoaching params={params} />
      </StatsPage>
    );
  }

  return (
    <div className={`${c.page} dash-scope gv-plain`} style={{ opacity: loading ? 0.75 : 1, transition: "opacity .2s ease" }}>
      {head}

      {/* 1. the period beside the period before, and the goal (the goals of every polo and consultant are in Metas, in the menu) */}
      <div className="gv-board">
        {SERIES.slice(0, 3).map((k) => (
          <CompareStat key={k.key} id={k.key} title={k.title} nowLabel={badge} now={Number(r.now[k.key]) || 0} before={before && before[k.key] !== undefined && before[k.key] !== null ? before[k.key] : null} />
        ))}
        <section className="gv-funnel-card" data-panel="goal" style={{ display: "grid", minWidth: 0, gridColumn: "1 / -1" }}>
          {main ? (
            <div className="pp-hero" style={{ alignContent: "center" }}>
              <PaceRing pct={main.mine.pct ?? (main.mine.target ? (main.mine.done / main.mine.target) * 100 : 0)} color="#fff" size={104} stroke={10} />
              <div style={{ flex: 1, minWidth: 180 }}>
                <div className="pp-hero-sub" style={{ marginTop: 0 }}>{main.title || "Minha meta"}{main.mine.reached ? " · meta batida" : ` · ${num(main.daysLeft)} dias restantes`}</div>
                <div className="pp-hero-num" style={{ marginTop: 4 }}>{num(main.mine.done)}<small> / {num(main.mine.target)}</small></div>
                <div className="pp-hero-sub">
                  {main.mine.reached ? "Você bateu a meta do período." : `Faltam ${num(main.mine.missing)}${main.mine.pace ? ` · ${String(main.mine.pace).replace(".", ",")} por dia para chegar lá` : ""}`}
                </div>
                {goals.slice(1).map((g) => (
                  <div key={g.id} className="pp-hero-sub" style={{ marginTop: 10, display: "flex", justifyContent: "space-between", gap: 12, borderTop: "1px solid rgba(255,255,255,.18)", paddingTop: 8 }}>
                    <span>{g.title}</span><b style={{ color: "#fff" }}>{num(g.mine.done)} / {num(g.mine.target)}</b>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="gv-card"><h3 className="gv-title">Minha meta</h3><EmptyNote>Você ainda não está em nenhuma meta ativa.</EmptyNote></div>
          )}
        </section>
      </div>

      {/* 3. today */}
      {today && (
        <Section title="Hoje" hint="O que você fez desde a meia-noite.">
          <div className="pk-grid-4">
            <CountStat id="today-attendances" label="Conversas atendidas" value={today.attendances} hint={dayGoal(today.attendances, targets.dailyAttendances)} tone={targets.dailyAttendances > 0 && today.attendances >= targets.dailyAttendances ? "good" : undefined} />
            <CountStat id="today-messages" label="Mensagens enviadas" value={today.messagesSent} hint={dayGoal(today.messagesSent, targets.dailyMessages)} tone={targets.dailyMessages > 0 && today.messagesSent >= targets.dailyMessages ? "good" : undefined} />
            <CountStat id="today-people" label="Pessoas contatadas" value={today.peopleContacted} />
            <CountStat id="today-enrollments" label="Matrículas" value={today.enrollments} />
          </div>
        </Section>
      )}

      {/* 4. what to do now */}
      <Section title="O que fazer agora" hint="Os pontos que dependem de você, do mais urgente ao menos.">
        <div className="pk-grid-wide">
          <GlowPanel id="todo" title="Prioridades">
            {todoShown.length ? <PriorityList items={todoShown.map((it) => ({ key: it.key, tone: it.tone, title: it.title, detail: it.detail, onClick: it.link ? () => go(it.link) : undefined,
              onDismiss: () => act(`i${it.key}`, (undone) => dismissInsight(it.key, undone)) }))} /> : <EmptyNote>Tudo em dia. Nenhum ponto pedindo atenção agora.</EmptyNote>}
          </GlowPanel>
          <GlowPanel id="reply" title={`Responder agora (${num(Math.max(0, Number(data.metrics.pendingReply || 0) - (data.focus.conversations || []).filter((v) => gone.has(`r${v.ticketId}`)).length))})`} sub="Leads em negociação que escreveram por último nos últimos 7 dias. Os mais antigos primeiro.">
            {waitingReply.length === 0 ? <EmptyNote>Ninguém esperando resposta sua.</EmptyNote> : (
              <div className="gv-rowlist">
                {waitingReply.slice(0, 5).map((v) => (
                  <div key={v.ticketId} className="gv-act-row">
                    <button type="button" className="gv-item gv-item-btn" onClick={() => go(v.link)}>
                      <Person name={v.name} size={32} />
                      <span className="gv-item-main"><b>{v.name}</b>{v.lastMessage ? <small className="gv-clip">{v.lastMessage}</small> : null}</span>
                      <span className="gv-cap">{when(v.at)}</span>
                    </button>
                    <span className="gv-acts">
                      <button type="button" className="gv-act" title="Não precisa responder (um ok, um obrigado). Volta se o cliente escrever de novo." onClick={() => act(`r${v.ticketId}`, (undone) => dismissReply(v.ticketId, undone))}><Check size={14} />Já resolvido</button>
                      <button type="button" className="gv-act" title="Encerra o atendimento. Se o cliente escrever de novo, a conversa reabre." onClick={() => act(`r${v.ticketId}`, (undone) => closeTicket(v.ticketId, user && user.id, undone))}><X size={14} />Finalizar</button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlowPanel>
          <GlowPanel id="due" title={`Tarefas e retornos de hoje (${num(dueToday.length)})`} sub="Tarefas que vencem hoje ou já venceram e leads com o próximo contato marcado para hoje.">
            {dueToday.length === 0 ? <EmptyNote>Nada vencendo hoje.</EmptyNote> : (
              <div className="gv-rowlist">
                {dueToday.slice(0, 8).map((k) => (
                  <div key={k.key} className="gv-act-row">
                    <button type="button" className="gv-item gv-item-btn" onClick={() => go(k.link)}>
                      <span className="gv-item-main"><b>{k.title}</b>{k.sub ? <small>{k.sub}</small> : null}</span>
                      {k.bad ? <span className="gv-tag" data-tone="bad">atrasada</span> : <span className="gv-cap">{k.right}</span>}
                    </button>
                    {k.done && <span className="gv-acts"><button type="button" className="gv-act" onClick={k.done}><CheckCircle2 size={14} />{k.doneLabel}</button></span>}
                  </div>
                ))}
              </div>
            )}
          </GlowPanel>
        </div>
      </Section>

      {/* 5. the other results, each against the period before */}
      <Section title="Mais resultados" hint="No período escolhido, comparados com o período anterior de mesma duração.">
        <div className="pk-grid">
          {RESULTS.map(([key, label, unit, lowerIsBetter]) => {
            const now = r.now[key];
            // the grades of the period before are not counted, so there is nothing to compare them with
            const d = key === "gradesSent" || !before ? null : change(now, before[key], unit === "percent");
            return <GlowStat key={key} id={key} label={label} value={unit === "minutes" && now !== null && now !== undefined ? minutesText(now) : fmt(now, unit)} delta={d} upIsGood={!lowerIsBetter} />;
          })}
        </div>
      </Section>

      {/* 5b. the money, the funnel against the average consultant and what to train (the same blocks the management opens) */}
      {data.detail && (
        <Section title="Resultado, funil e treino" hint="Taxa paga e mensalidade do período, onde você perde leads comparado com a média da equipe e o que estudar.">
          <DetailBlocks data={data} blocks={["result", "funnel", "train"]} />
        </Section>
      )}

      {/* 6. the leads */}
      <Section title={`Meus leads agora (${num(leads.open)} em andamento)`} hint="Os seus leads em cada etapa do funil hoje."
        action={<button type="button" className="pk-btn" onClick={() => go("/crm")}>Abrir meu funil</button>}>
        <section className="gv-card" data-panel="funnel">
          {(leads.waiting > 0 || leads.stale > 0) && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {leads.waiting > 0 && <button type="button" className="gv-tag" data-tone="bad" style={{ border: 0, cursor: "pointer", font: "inherit", fontSize: 12.5, fontWeight: 650, padding: "5px 12px" }} onClick={() => go("/crm")}>{num(leads.waiting)} sem primeiro contato</button>}
              {leads.stale > 0 && <button type="button" className="gv-tag" data-tone="warn" style={{ border: 0, cursor: "pointer", font: "inherit", fontSize: 12.5, fontWeight: 650, padding: "5px 12px" }} onClick={() => go("/crm?followUp=overdue")}>{num(leads.stale)} esfriando</button>}
            </div>
          )}
          {/* Saúde da carteira: the open leads by the days since the last contact, and the conversations forgotten */}
          {leads.health && leads.health.total > 0 && (
            <div aria-label="Saúde da carteira" style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", height: 8, borderRadius: 99, overflow: "hidden", background: "var(--surface-2)" }} aria-hidden="true">
                {[["emDia", "var(--c-won)"], ["esfriando", "var(--c-warn)"], ["parados", "var(--c-lost)"]].map(([k, c]) => leads.health[k] > 0 && <span key={k} style={{ width: `${(leads.health[k] / leads.health.total) * 100}%`, background: c }} />)}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-2)", display: "flex", gap: 12, flexWrap: "wrap" }}>
                <span><b style={{ color: "var(--c-won)" }}>{num(leads.health.emDia)}</b> em dia (até 3 dias)</span>
                <span><b style={{ color: "var(--c-warn)" }}>{num(leads.health.esfriando)}</b> esfriando (3 a 14 dias)</span>
                <span><b style={{ color: "var(--c-lost)" }}>{num(leads.health.parados)}</b> parados (mais de 14 dias)</span>
                {Number(data.metrics.forgottenReply || 0) > 0 && <span><b>{num(data.metrics.forgottenReply)}</b> {Number(data.metrics.forgottenReply) === 1 ? "conversa esquecida" : "conversas esquecidas"}</span>}
              </div>
            </div>
          )}
          {funnel.some((s) => s.value > 0)
            ? <Funnel steps={funnel} onStep={() => go("/crm")} valueHint="Leads nesta etapa agora" footer="O número é quem está em cada etapa agora; a porcentagem, quem está nela ou adiante." />
            : <EmptyNote>Nenhum lead em andamento com você.</EmptyNote>}
        </section>
      </Section>

      {/* the goals of the consultant's polos (the same cards the management sees) */}

      {/* 7. orientation */}
      <Section title="Orientações para você" hint="Da revisão diária das suas conversas e da comparação com a média da equipe.">
        <div className="pk-grid-wide">
          <GlowPanel id="tips" title="Pelos seus números">
            {(data.tips || []).length === 0 ? <EmptyNote>Nada fora da média da equipe no período. Continue assim.</EmptyNote>
              : <ul className="gv-notes">{(data.tips || []).map((x) => <li key={x}>{x}</li>)}</ul>}
          </GlowPanel>
          <GlowPanel id="coaching" title="Da revisão das suas conversas" sub="A IA lê as conversas do dia, sem dados pessoais, e só mostra o que se repete.">
            {!coaching || (!coaching.items.length && !(coaching.strengths || []).length) ? (
              <EmptyNote>Ainda não há conversas suas revisadas no período.</EmptyNote>
            ) : (
              <>
                <ul className="gv-notes">{coaching.items.map((it) => <li key={`${it.kind}-${it.key}`}>{it.text}</li>)}</ul>
                {(coaching.strengths || []).length > 0 && <div className="gv-cap" style={{ marginTop: 10 }}>Pontos fortes: {coaching.strengths.join(", ")}</div>}
              </>
            )}
          </GlowPanel>
          <GlowPanel id="process" title="O que faltou do processo de vendas" sub="Pelo que aconteceu em cada conversa sua do período (sem IA): uma etapa que ficou para trás enquanto a conversa avançou.">
            {!process.conversations ? (
              <EmptyNote>Ainda não há conversas suas com o processo no período.</EmptyNote>
            ) : skippedSteps.length === 0 ? (
              <EmptyNote>{`Nenhuma etapa pulada nas ${num(process.conversations)} conversas do período.`}</EmptyNote>
            ) : (
              <ul className="gv-notes">
                {skippedSteps.map((st) => (
                  <li key={st.key}><strong>{st.label}</strong>{`: faltou em ${num(st.skipped)} de ${num(process.conversations)} ${process.conversations === 1 ? "conversa" : "conversas"} (${fmt(st.share, "percent")})`}</li>
                ))}
              </ul>
            )}
          </GlowPanel>
        </div>
      </Section>

      {/* 8. how the person attends, from the reading of the conversations copied from their WhatsApp (its own period: 90 days by default) */}
      <MyReadingCoaching params={params} />
    </div>
  );
};

export default MyPerformance;
