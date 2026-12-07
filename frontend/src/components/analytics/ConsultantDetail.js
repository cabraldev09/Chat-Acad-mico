import React from "react";
import { useHistory } from "react-router-dom";
import Drawer from "@material-ui/core/Drawer";
import { X } from "lucide-react";

import { BRAND, PRESENCE, brl, minutesText, num, useAnalytics } from "./kit";
import "../../styles/overview.css";

// The detail of one consultant in four blocks (Estatísticas, and the person's own Meu desempenho): Resultado, Funil dele, Como trabalha and
// O que treinar. Every number comes from /analytics/consultant/:id or /analytics/me/overview (the "detail" of the answer); nothing is
// computed here but the width of a bar.

const pct = (v) => (v === null || v === undefined ? "—" : `${String(Math.round(v * 10) / 10).replace(".", ",")}%`);
const mins = (v) => (v === null || v === undefined ? "—" : minutesText(v));

const Block = ({ title, sub, children }) => (
  <section className="ov-panel">
    <header><div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div></header>
    {children}
  </section>
);

const Fact = ({ label, value, hint }) => (
  <div className="cd-fact"><span>{label}</span><b>{value}</b>{hint ? <small>{hint}</small> : null}</div>
);

const Result = ({ m, goals }) => {
  const goal = (goals || [])[0];
  return (
    <Block title="Resultado" sub="Matrículas e dinheiro do período.">
      <div className="cd-facts">
        <Fact label="Matrículas" value={num(m.enrollments)} hint={m.conversion === null || m.conversion === undefined ? undefined : `${pct(m.conversion)} dos leads trabalhados`} />
        <Fact label="Taxa paga" value={brl(m.feePaid)} hint={`${num(m.feePayments)} ${m.feePayments === 1 ? "pagamento" : "pagamentos"}`} />
        <Fact label="Mensalidade contratada" value={brl(m.monthlyContracted)} hint={m.monthlyEstimated ? `${num(m.monthlyEstimated)} estimada${m.monthlyEstimated === 1 ? "" : "s"} pelo curso` : undefined} />
        {goal && goal.mine ? <Fact label="Meta" value={`${num(goal.mine.done)} de ${num(goal.mine.target)}`} hint={goal.title} /> : null}
      </div>
    </Block>
  );
};

const Funnel = ({ funnel }) => {
  const stages = ((funnel && funnel.stages) || []).filter((s) => s.type !== "lost" && (s.entered || s.teamEntered || s.lost));
  if (!stages.length) return <Block title="Funil dele" sub="Leads que entraram em cada etapa, ao lado da média de um consultor da equipe."><p className="ov-note">Nenhum lead entrou no funil no período.</p></Block>;
  const max = Math.max(1, ...stages.map((s) => Math.max(s.entered, s.teamEntered)));
  const worst = funnel.worst;
  return (
    <Block title="Funil dele" sub={worst ? `Onde mais perde: ${worst.name} (${num(worst.lost)} ${worst.lost === 1 ? "lead" : "leads"}, ${pct(worst.lossRate)} dos que entraram).` : "Leads que entraram em cada etapa, ao lado da média de um consultor da equipe."}>
      <div className="cd-funnel">
        {stages.map((s) => (
          <div key={s.stageId} className="cd-stage" data-worst={s.worst ? "1" : undefined}>
            <span className="cd-stage__name" title={s.name}>{s.name}</span>
            <span className="cd-bars" aria-hidden="true">
              <span className="cd-bar"><i style={{ width: `${(s.entered / max) * 100}%` }} /></span>
              <span className="cd-bar cd-bar--team"><i style={{ width: `${(s.teamEntered / max) * 100}%` }} /></span>
            </span>
            <span className="cd-stage__num">
              <b>{num(s.entered)}</b> entraram{s.type === "open" ? <>, perdeu <b>{num(s.lost)}</b></> : null}
            </span>
            {s.type === "open" && (s.lost > 0 || s.teamLossRate !== null) && (
              <span className="cd-stage__why">
                Perda {pct(s.lossRate)}, equipe {pct(s.teamLossRate)}.{s.reasons && s.reasons.length ? ` Motivos: ${s.reasons.map((r) => `${r.reason} (${num(r.n)})`).join(", ")}.` : ""}
              </span>
            )}
          </div>
        ))}
      </div>
      <p className="ov-note" style={{ marginTop: 10 }}>Barra escura: o consultor. Barra clara: a média por consultor, numa equipe de {num(funnel.teamSize)}.</p>
    </Block>
  );
};

const Work = ({ m, process, coaching }) => {
  const skipped = ((process && process.steps) || []).filter((s) => s.skipped > 0).slice(0, 3);
  const followUp = coaching && coaching.followUp;
  return (
    <Block title="Como trabalha" sub="Velocidade, retorno, propostas e o processo de venda seguido nas conversas.">
      <div className="cd-facts">
        <Fact label="1ª resposta" value={mins(m.firstContactMinutes)} hint="Média em horário comercial" />
        <Fact label="Tempo de resposta" value={mins(m.replyMinutes)} hint="Cada vez que o cliente escreveu, em horário comercial" />
        <Fact label="Taxa de resposta" value={m.answeredRate === null || m.answeredRate === undefined ? "—" : `${String(m.answeredRate).replace(".", ",")}%`} hint="Respondidas em até 24 h" />
        <Fact label="Resposta ao lead" value={mins(process && process.replyMedianMin)} hint={process && process.replyWithinSlaPct !== null && process.replyWithinSlaPct !== undefined ? `${pct(process.replyWithinSlaPct)} no prazo` : "Mediana"} />
        <Fact label="Retorno ao lead" value={followUp && followUp.n ? pct(followUp.pct) : "—"} hint={followUp && followUp.n ? `nas ${num(followUp.n)} conversas avaliadas` : `${num(m.followUpsDue)} para hoje`} />
        <Fact label="Propostas enviadas" value={num(m.proposalsSent)} hint={`${num(m.proposalsViewed)} abertas pelo lead`} />
        <Fact label="Processo seguido" value={pct(process && process.processAvg)} hint={process && process.conversations ? `em ${num(process.conversations)} conversas` : "Sem conversas com processo"} />
      </div>
      {skipped.length > 0 && (
        <p className="ov-note" style={{ marginTop: 12 }}>Etapas que mais pula: {skipped.map((s) => `${s.label} (${num(s.skipped)} de ${num(process.conversations)})`).join(", ")}.</p>
      )}
    </Block>
  );
};

const Train = ({ coaching }) => {
  if (!coaching || !coaching.evaluated) {
    return <Block title="O que treinar" sub="Pela leitura das conversas pela IA."><p className="ov-note">Nenhuma conversa avaliada no período.</p></Block>;
  }
  const by = coaching.byStage || { lost: [], won: [], wonPattern: [] };
  return (
    <Block title="O que treinar" sub={`Pela leitura de ${num(coaching.evaluated)} ${coaching.evaluated === 1 ? "conversa" : "conversas"}. As etapas vêm do CRM.`}>
      <div className="cd-facts" style={{ alignItems: "start" }}>
        <div>
          <h3 style={{ fontSize: 13, margin: "0 0 8px" }}>Estudar</h3>
          {coaching.improve.length ? (
            <ol className="cd-list" style={{ paddingLeft: 18, listStyle: "decimal" }}>
              {coaching.improve.map((i) => <li key={i.code}><b>{i.label} ({num(i.n)})</b><span>{i.how}</span></li>)}
            </ol>
          ) : <p className="ov-note">Nada se repetiu.</p>}
        </div>
        <div>
          <h3 style={{ fontSize: 13, margin: "0 0 8px" }}>Onde perde</h3>
          {by.lost.length ? (
            <ul className="cd-list">
              {by.lost.map((s) => <li key={s.stage}><b>{s.stage} ({num(s.n)})</b><span>{s.reasons.map((r) => `${r.reason} (${num(r.n)})`).join(", ")}</span></li>)}
            </ul>
          ) : <p className="ov-note">Nenhuma perda lida.</p>}
        </div>
        <div>
          <h3 style={{ fontSize: 13, margin: "0 0 8px" }}>Onde matricula</h3>
          {by.won.length ? (
            <ul className="cd-list">
              {by.won.map((s) => <li key={s.stage}><b>{s.stage} ({num(s.n)})</b></li>)}
              {by.wonPattern.length > 0 && <li><span>Nas matrículas: {by.wonPattern.map((p) => `${p.label.toLowerCase()} em ${pct(p.pct)}`).join(", ")}.</span></li>}
            </ul>
          ) : <p className="ov-note">Nenhuma matrícula lida.</p>}
        </div>
      </div>
    </Block>
  );
};

// the four blocks, from the answer of the server (the bundle of the person plus "detail"); "blocks" picks some of them (Meu desempenho
// already shows the result on top)
export const DetailBlocks = ({ data, blocks = ["result", "funnel", "work", "train"] }) => {
  const m = data.metrics || {};
  const d = data.detail || {};
  return (
    <div className="cd">
      {blocks.includes("result") && <Result m={m} goals={data.goals} />}
      {blocks.includes("funnel") && <Funnel funnel={d.funnel} />}
      {blocks.includes("work") && <Work m={m} process={d.process} coaching={d.coaching} />}
      {blocks.includes("train") && <Train coaching={d.coaching} />}
    </div>
  );
};

// the detail opens on the side, over the list
export const ConsultantDrawer = ({ userId, period, onClose }) => {
  const history = useHistory();
  const { data, error, reload } = useAnalytics(`/analytics/consultant/${userId}`, period);
  const p = data && data.presence;
  const down = p && p.whatsapp && p.whatsapp.state !== "connected";
  return (
    <Drawer anchor="right" open onClose={onClose} PaperProps={{ style: { width: "min(820px, 100vw)", background: "var(--surface-2)" } }}>
      <div style={{ padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, position: "sticky", top: 0, zIndex: 2, background: BRAND.blue, color: "#fff" }}>
        <div style={{ minWidth: 0 }}>
          <b style={{ fontSize: 15, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{data ? data.user.name : "Detalhes do consultor"}</b>
          {p && <span style={{ fontSize: 12.5, opacity: 0.85 }}>{(PRESENCE[p.state] || PRESENCE.off).label}{down ? `, WhatsApp ${p.whatsapp.state === "none" ? "não conectado" : "desconectado"}` : ""}</span>}
        </div>
        <button type="button" aria-label="Fechar" onClick={onClose} style={{ border: 0, background: "rgba(255,255,255,.14)", color: "#fff", borderRadius: 10, width: 36, height: 36, cursor: "pointer", display: "grid", placeItems: "center", flex: "none" }}><X size={18} /></button>
      </div>
      <div style={{ padding: 16 }}>
        {!data && !error && <div className="cd" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="ov-skel" style={{ height: 120, width: "100%" }} />)}</div>}
        {!data && error && (
          <div className="ov-panel ov-error" role="alert"><span style={{ flex: 1 }}>Não foi possível carregar o consultor.</span><button type="button" className="ov-btn" onClick={reload}>Tentar de novo</button></div>
        )}
        {data && <DetailBlocks data={data} />}
        {data && data.metrics && data.metrics.tasksOverdue > 0 && (
          <div style={{ marginTop: 16 }}>
            <button type="button" className="ov-btn" onClick={() => history.push(`/crm/tarefas?scope=all&status=overdue&userId=${userId}`)}>Ver as {num(data.metrics.tasksOverdue)} tarefas atrasadas</button>
          </div>
        )}
      </div>
    </Drawer>
  );
};

export default ConsultantDrawer;
