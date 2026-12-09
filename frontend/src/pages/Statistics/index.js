import React, { useContext, useEffect, useMemo, useState } from "react";
import { Redirect, useLocation } from "react-router-dom";

import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import StatsHubBar from "../../components/StatsHub";
import { useKit, PeriodPicker, periodParams } from "../../components/analytics/kit";
import { BoardHead } from "../../components/peak";
import { TeamReadingCoaching } from "../../components/analytics/ReadingCoaching";
import { Tutoring } from "../../components/analytics/tutoring";
import useUiV2 from "../../hooks/useUiV2";
import Sends from "./Sends";
import WinLoss from "./WinLoss";
import Overview, { OverviewFilter } from "./Overview";
import { Consultants, MoreReports, PolosAndGoals, ProcessByConsultant, Training } from "./blocks";
import StatsV2 from "./StatsV2";

// the numbers of the tutoring moved to components/analytics/tutoring.js (TutoriaStats uses them too); kept here for the old imports
export { Tutoring };

// Estatísticas: one page with the tabs of the management (the tab comes in ?aba=, so the hub bar and a link open the right one). A tab
// already opened stays mounted when the person moves to another one, so going back is instant and nothing blinks.
const TABS = ["geral", "mais", "consultores", "funil", "polos", "treinamento", "disparos"];
const TITLES = { geral: "Estatísticas", mais: "Estatísticas: mais relatórios", consultores: "Estatísticas: consultores", funil: "Estatísticas: funil", polos: "Estatísticas: polos e metas", treinamento: "Estatísticas: treinamento", disparos: "Estatísticas: disparos" };
const LEADS = {
  geral: "Matrículas, taxa paga e mensalidade do período, e quem trouxe cada uma.",
  mais: "O que acontece agora, as metas dos polos, o atendimento e o comercial.",
  consultores: "Cada consultor no período: conversas, matrículas, resposta, o processo e o que cada um vende.",
  funil: "Win-Loss por etapa: quantos leads entram, avançam e se perdem em cada etapa do funil, e quanto tempo ficam nela.",
  polos: "As metas do semestre, os números de cada polo e os horários e metas diárias da equipe.",
  treinamento: "Como cada consultor atende, pela leitura das conversas do WhatsApp, e o que a revisão diária da IA encontrou repetindo.",
  disparos: "Os pedidos de liberação de disparos e o que cada pessoa enviou e gastou com a Meta e a IA no período.",
};

// with ui_v2_stats (on by default) the new screens (StatsV2.js); off, the screen of always, unchanged
export default function Statistics() {
  const v2 = useUiV2("stats");
  return v2 ? <StatsV2 /> : <StatisticsClassic />;
}

function StatisticsClassic() {
  const c = useKit();
  const { search } = useLocation();
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  const tutor = !!user && ["tutor", "academico"].includes(user.role);
  const wanted = new URLSearchParams(search).get("aba") || "geral";
  const tab = TABS.includes(wanted) ? wanted : "geral";
  // the period can come in the address (the "Ver por consultor" of the Painel do CRM)
  const [period, setPeriod] = useState(() => {
    const q = new URLSearchParams(search);
    const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "");
    return day(q.get("from")) ? { range: "custom", from: day(q.get("from")), to: day(q.get("to")) || day(q.get("from")) } : { range: "month" };
  });
  const params = useMemo(() => periodParams(period), [period]);
  // the lean overview has its own filter: this month, last month or 90 days, and the polo
  const [overview, setOverview] = useState({ preset: "month", poloId: null, institutionId: null });
  const [visited, setVisited] = useState(() => new Set([tab]));
  useEffect(() => { setVisited((v) => (v.has(tab) ? v : new Set([...v, tab]))); }, [tab]);
  if (tutor) return <Redirect to="/estatisticas/tutoria" />;
  // a consultant has their own place (Meu desempenho); the statistics of the team are the management's
  if (!manager) return <Redirect to="/meu-desempenho" />;
  const view = { geral: <Overview filter={overview} onPolo={(poloId) => setOverview((o) => ({ ...o, poloId }))} />, mais: <MoreReports params={params} period={period} />, consultores: <Consultants params={params} />, funil: <WinLoss params={params} />, polos: <PolosAndGoals params={params} period={period} />, treinamento: <><ProcessByConsultant params={params} /><TeamReadingCoaching params={params} /><Training params={params} /></>, disparos: <Sends params={params} /> };
  return (
    <div className={`${c.page} dash-scope gv-plain`}>
      <StatsHubBar />
      <div style={{ marginBottom: 20 }}>
        <BoardHead title={TITLES[tab]} sub={LEADS[tab]}>{tab === "geral" ? <OverviewFilter value={overview} onChange={setOverview} /> : <PeriodPicker value={period} onChange={setPeriod} />}</BoardHead>
      </div>
      {TABS.filter((k) => visited.has(k)).map((k) => (
        <div key={k} hidden={k !== tab}>{view[k]}</div>
      ))}
    </div>
  );
}
