import React, { useEffect, useMemo, useState } from "react";
import { useHistory } from "react-router-dom";
import Drawer from "@material-ui/core/Drawer";
import { TextField, MenuItem } from "@material-ui/core";
import { Ban, Clock, UserPlus, BadgeCheck } from "lucide-react";

import api from "../../services/api";
import { useAnalytics, num } from "../../components/analytics/kit";
import { GlowPanel, GlowStat } from "../../components/peak";
import { activePipelines, defaultPipeline, usePipelineChoice } from "../CRM/pipelines";

// Estatísticas > Funil: Win-Loss by column. For each column of the funnel: how many leads are in it now, how many entered it in the
// period, how many moved on and how many were lost while in it, and how long a lead stays in it (the median). Every number opens the
// leads behind it. It comes from the moves written in the history of each lead; nothing is estimated.

const KINDS = { now: "Estão nela agora", entered: "Entraram no período", advanced: "Avançaram no período", lost: "Perdidos nela no período" };
const days = (v) => (v === null || v === undefined ? "-" : v < 1 ? `${Math.max(1, Math.round(v * 24))} h` : `${String(v).replace(".", ",")} ${v === 1 ? "dia" : "dias"}`);
const when = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

const LeadsOf = ({ open, params, onClose }) => {
  const history = useHistory();
  const query = useMemo(() => ({ ...params, stageId: open.stage.stageId, kind: open.kind }), [params, open]);
  const { data, loading, error, reload } = useAnalytics("/analytics/win-loss/leads", query);
  const rows = data || [];
  return (
    <Drawer anchor="right" open onClose={onClose} PaperProps={{ style: { width: "min(640px, 100vw)", background: "var(--surface-2)", padding: 16 } }}>
      <GlowPanel title={`${open.stage.name}: ${KINDS[open.kind].toLowerCase()}`} sub={rows.length >= 300 ? "Mostrando os 300 mais recentes." : `${num(rows.length)} lead(s)`}
        action={<button type="button" className="pk-btn" onClick={onClose}>Fechar</button>}
        loading={loading && !data} error={error && !data} onRetry={reload} empty={!!data && !rows.length} emptyText="Nenhum lead.">
        <table className="pk-table pk-stack">
          <thead><tr><th>Lead</th><th>Responsável</th><th>Etapa agora</th><th>Quando</th><th aria-label="Abrir" /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td data-main="1" style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{r.name}</td>
                <td data-label="Responsável">{r.owner || "Sem responsável"}</td>
                <td data-label="Etapa agora">{r.stage || "-"}</td>
                <td data-label="Quando" style={{ whiteSpace: "nowrap" }}>{when(r.at)}</td>
                <td className="r"><button type="button" className="pk-btn" onClick={() => history.push(`/crm?lead=${r.id}`)} aria-label={`Abrir ${r.name}`}>Abrir</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </GlowPanel>
    </Drawer>
  );
};

const Num = ({ value, onClick, label, tone }) => (value ? (
  <button type="button" className="pk-btn" onClick={onClick} aria-label={label} style={{ minWidth: 48, fontWeight: 700, color: tone || undefined }}>{num(value)}</button>
) : <span style={{ display: "inline-block", minWidth: 48, textAlign: "center", color: "var(--text-2)" }}>0</span>);

const WinLoss = ({ params }) => {
  const [pipelines, setPipelines] = useState([]);
  useEffect(() => { api.get("/crm/pipelines").then(({ data }) => setPipelines(data || [])).catch(() => {}); }, []);
  const funnels = activePipelines(pipelines);
  const [pipelineId, setPipelineId] = usePipelineChoice(pipelines);
  const funnel = pipelineId || (defaultPipeline(pipelines) || {}).id || undefined;
  const query = useMemo(() => ({ ...params, pipelineId: funnel }), [params, funnel]);
  const { data, loading, error, reload } = useAnalytics("/analytics/win-loss", query);
  const [open, setOpen] = useState(null);
  const d = data || { stages: [], totals: { created: 0, enrolled: 0, lost: 0 } };
  const wait = loading && !data;
  const stages = d.stages || [];
  const openStages = stages.filter((s) => s.type === "open");
  const slowest = openStages.filter((s) => s.medianDays !== null).sort((a, b) => b.medianDays - a.medianDays)[0];
  const show = (stage, kind) => setOpen({ stage, kind });
  return (
    <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
      {funnels.length > 1 && (
        <TextField select size="small" variant="outlined" label="Funil" value={funnel || ""} onChange={(e) => setPipelineId(e.target.value)} style={{ maxWidth: 260 }}>
          {funnels.map((f) => <MenuItem key={f.id} value={f.id}>{f.name}</MenuItem>)}
        </TextField>
      )}
      <div className="pk-grid">
        <GlowStat id="wl-created" label="Leads que chegaram" icon={UserPlus} loading={wait} value={num(d.totals.created)} hint="Criados no período, neste funil" />
        <GlowStat id="wl-enrolled" label="Matrículas" icon={BadgeCheck} tone="good" loading={wait} value={num(d.totals.enrolled)} hint="Leads que entraram em Matriculado no período" />
        <GlowStat id="wl-lost" label="Perdidos" icon={Ban} tone={d.totals.lost ? "bad" : undefined} loading={wait} value={num(d.totals.lost)} hint="Leads levados a uma etapa de perda no período" />
        <GlowStat id="wl-slow" label="Etapa mais lenta" icon={Clock} tone={slowest ? "warn" : undefined} loading={wait} value={slowest ? days(slowest.medianDays) : "-"} hint={slowest ? `Mediana em “${slowest.name}”` : "Sem movimentos no período"} />
      </div>
      <GlowPanel id="win-loss" title="Win-Loss por etapa" sub="Toque em um número para ver os leads. Avançaram: foram para uma etapa seguinte ou para Matriculado. Tempo: mediana dos leads que saíram da etapa no período."
        loading={wait} error={!!error && !data} onRetry={reload} empty={!!data && !stages.length} emptyText="Este funil ainda não tem etapas.">
        <table className="pk-table pk-stack">
          <thead>
            <tr><th>Etapa</th><th className="r">Estão nela</th><th className="r">Entraram</th><th className="r">Avançaram</th><th className="r">Perdidos nela</th><th className="r">Avanço</th><th className="r">Tempo na etapa</th></tr>
          </thead>
          <tbody>
            {stages.map((s) => (
              <tr key={s.stageId}>
                <td data-main="1" style={{ fontWeight: 600 }}>
                  <span aria-hidden="true" style={{ display: "inline-block", width: 9, height: 9, borderRadius: 99, background: s.color || "var(--c-muted)", marginRight: 8 }} />{s.name}
                </td>
                <td className="r" data-label="Estão nela"><Num value={s.now} onClick={() => show(s, "now")} label={`Ver os ${s.now} leads em ${s.name}`} /></td>
                <td className="r" data-label="Entraram"><Num value={s.entered} onClick={() => show(s, "entered")} label={`Ver os ${s.entered} leads que entraram em ${s.name}`} /></td>
                <td className="r" data-label="Avançaram">{s.type === "open" ? <Num value={s.advanced} onClick={() => show(s, "advanced")} label={`Ver os ${s.advanced} leads que avançaram de ${s.name}`} tone="var(--pk-good)" /> : "-"}</td>
                <td className="r" data-label="Perdidos nela">{s.type === "open" ? <Num value={s.lost} onClick={() => show(s, "lost")} label={`Ver os ${s.lost} leads perdidos em ${s.name}`} tone="var(--pk-bad)" /> : "-"}</td>
                <td className="r" data-label="Avanço">{s.advanceRate === null ? "-" : `${s.advanceRate}%`}</td>
                <td className="r" data-label="Tempo na etapa" title={s.measured ? `${num(s.measured)} saída(s) medidas; média ${days(s.avgDays)}` : undefined}>{s.type === "open" ? days(s.medianDays) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </GlowPanel>
      {open && <LeadsOf open={open} params={query} onClose={() => setOpen(null)} />}
    </div>
  );
};

export default WinLoss;
