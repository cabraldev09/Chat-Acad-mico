import React, { useContext, useEffect, useMemo, useState } from "react";
import { Redirect, useHistory } from "react-router-dom";
import { BarChart3, Clock, AlertTriangle, UserX, CheckCheck } from "lucide-react";

import MainContainer from "../../components/MainContainer";
import StatsHubBar from "../../components/StatsHub";
import { Tutoring } from "../../components/analytics/tutoring";
import TutorPanel from "../Tutoria/TutorPanel";
import { BarsChart } from "../../components/charts";
import { GlowPanel, GlowStat, RangePicker, rangeDates, useCycle } from "../../components/peak";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import { hubHome } from "../../components/StatsHub";
import useUiV2 from "../../hooks/useUiV2";
import { SectionCard, StatsPage } from "../../components/analytics/StatsPage";
import StatTile from "../../components/ui/StatTile";
import FilterBar from "../../components/ui/FilterBar";


// Estatísticas → Tutoria: the ambientação in numbers (first contact, within the deadline, late, without tutor, finished per week)
// and the performance of each tutor in the period. The board of each student stays in "Alunos da tutoria".
const hoursText = (h) => (h === null || h === undefined ? "—" : h < 1 ? "menos de 1 h" : h < 48 ? `${String(h).replace(".", ",")} h` : `${Math.round(h / 24)} dias`);

export default function TutoriaStats() {
  const history = useHistory();
  const v2 = useUiV2("stats");
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  // the same five periods of the other statistics; the server gets the two dates
  const [period, setPeriod] = useState({ range: "month" });
  const cycle = useCycle();
  const { from, to } = useMemo(() => rangeDates(period, cycle), [period, cycle]);
  const tutoringParams = useMemo(() => (["today", "week", "month"].includes(period.range) ? { range: period.range } : { range: "custom", from, to }), [period.range, from, to]);
  const [stats, setStats] = useState(null);
  // the tutoring numbers are for the management and the tutors: anyone else goes to their own numbers (no request, no "sem permissão")
  const allowed = manager || (!!user && ["tutor", "academico"].includes(user.role));
  const [again, setAgain] = useState(0);
  useEffect(() => { if (!allowed) return; setStats(null); api.get("/onboarding/stats", { params: { from, to } }).then(({ data }) => setStats(data)).catch((e) => { toastError(e); setStats(false); }); }, [from, to, allowed, again]);
  const late = stats ? stats.totals.late : 0;
  const noTutor = stats ? stats.totals.withoutTutor : 0;
  const kpis = stats ? [
    ["done", CheckCheck, stats.doneInPeriod, "Ambientações concluídas", stats.period, "good"],
    ["received", BarChart3, stats.enrolledInPeriod, "Alunos recebidos", stats.period],
    ["first", Clock, hoursText(stats.avgFirstContactHours), "Tempo até o primeiro contato", `Média, ${stats.period}`],
    ["sla", CheckCheck, stats.withinSlaShare === null ? "—" : `${stats.withinSlaShare}%`, `Iniciadas em até ${stats.slaHours} h`, stats.period],
    ["late", AlertTriangle, late, "Atrasadas agora", late ? "Passaram do prazo de início" : "Nenhuma atrasada", late ? "bad" : "good"],
    ...(manager ? [["noTutor", UserX, noTutor, "Alunos sem tutor", noTutor ? "Distribua para um tutor" : "Todos com tutor", noTutor ? "warn" : "good"]] : []),
  ] : [];
  if (!allowed) return <Redirect to={hubHome(user)} />;
  if (v2) {
    const weeks = stats ? stats.weeks.map((w) => ({ ...w, short: w.weekStart.split("-").reverse().slice(0, 2).join("/") })) : [];
    return (
      <MainContainer>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <StatsPage title={manager ? "Desempenho da tutoria" : "Meus números da tutoria"}
            description={manager ? "A ambientação dos alunos matriculados e o trabalho de cada tutor." : "Só os seus alunos: quantos chegaram, quantos você ambientou e quanto tempo levou o primeiro contato."}
            actions={<button type="button" className="ui-btn" onClick={() => history.push("/meus-alunos")}>Abrir os alunos</button>}
            filter={<FilterBar period={period} onPeriod={setPeriod} cycle={cycle} />}
            tiles={stats === false ? null : stats === null ? [0, 1, 2, 3].map((i) => <StatTile key={i} label="Carregando" loading />)
              : kpis.map(([id, , value, label, hint]) => <StatTile key={id} id={id} label={label} value={value} hint={hint} />)}
            chart={stats === false ? <SectionCard title="Ambientação" error="Não foi possível carregar os números da tutoria." onRetry={() => setAgain((x) => x + 1)} /> : (
              <SectionCard title="Alunos ambientados por semana" description="Concluídos nas últimas 8 semanas." loading={stats === null}
                empty={!!stats && !weeks.some((w) => w.done)} emptyTitle="Nenhuma ambientação concluída nessas semanas.">
                <div role="img" aria-label={`Ambientações concluídas por semana: ${weeks.map((w) => w.done).join(", ")}`}>
                  <BarsChart data={weeks} xKey="short" keys={[["done", "Concluídos", "won"]]} height={200} />
                </div>
              </SectionCard>
            )}
          >
            <SectionCard title="O que pede cuidado" description="Alunos sem contato, risco de evasão, rematrículas e onde a ambientação para.">
              <Tutoring params={tutoringParams} />
            </SectionCard>
            {manager && <SectionCard title="Tutores" description="O trabalho de cada tutor no período."><TutorPanel /></SectionCard>}
          </StatsPage>
        </div>
      </MainContainer>
    );
  }
  return (
    <MainContainer>
      <div className="gv-plain" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 2px 24px" }}>
        <StatsHubBar />
        <div className="gv-head" style={{ marginBottom: 20 }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <h1>{manager ? "Desempenho da tutoria" : "Meus números da tutoria"}</h1>
            <p>{manager ? "A ambientação dos alunos matriculados e o trabalho de cada tutor." : "Só os seus alunos: quantos chegaram, quantos você ambientou e quanto tempo levou o primeiro contato."}</p>
          </div>
          <RangePicker value={period} onChange={setPeriod} cycle={cycle} />
          <button type="button" className="gv-btn" style={{ background: "#fff", color: "#0b4279", alignSelf: "auto" }} onClick={() => history.push("/meus-alunos")}>Abrir os alunos</button>
        </div>
        {/* what needs care now: students without contact, risk of dropping out, re-enrollments and where the onboarding stops */}
        <div style={{ marginBottom: 16 }}><Tutoring params={tutoringParams} /></div>
        {stats === false && <GlowPanel error onRetry={() => setAgain((n) => n + 1)} />}
        {stats === null && <div className="pk-grid" style={{ marginBottom: 16 }} aria-busy="true">{[0, 1, 2, 3].map((i) => <GlowStat key={i} id={`load-${i}`} label="Carregando" loading />)}</div>}
        {stats && (
          <>
            <div className="pk-grid" style={{ marginBottom: 16 }}>
              {kpis.map(([id, Icon, n, label, hint, tone]) => <GlowStat key={id} id={id} icon={Icon} label={label} value={typeof n === "number" ? n.toLocaleString("pt-BR") : n} hint={hint} tone={tone} />)}
            </div>
            <div style={{ marginBottom: 16 }}>
              <GlowPanel tone="good" title="Alunos ambientados por semana" sub="Concluídos nas últimas 8 semanas.">
                <div role="img" aria-label={`Ambientações concluídas por semana: ${stats.weeks.map((w) => w.done).join(", ")}`}>
                  <BarsChart data={stats.weeks.map((w) => ({ ...w, short: w.weekStart.split("-").reverse().slice(0, 2).join("/") }))} xKey="short" keys={[["done", "Concluídos", "won"]]} height={170} />
                </div>
              </GlowPanel>
            </div>
          </>
        )}
        {manager && <TutorPanel />}
      </div>
    </MainContainer>
  );
}
