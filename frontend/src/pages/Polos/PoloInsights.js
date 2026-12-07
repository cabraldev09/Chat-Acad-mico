import React, { useCallback, useEffect, useState } from "react";
import { Drawer, IconButton, Typography } from "@material-ui/core";
import CloseIcon from "@material-ui/icons/Close";

import api from "../../services/api";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui";
import { money } from "../../components/TeamManagement";

// Polos e equipes: os números do mês em cada cartão (GET /team/polos) e o detalhe de um polo (GET /team/polos/:id) com o ranking
// interno dos consultores e o funil dos leads em aberto. A coordenação vê só os seus polos (backend/src/services/TeamServices/TeamOverview.ts).

const tile = { flex: "1 1 96px", minWidth: 0, padding: "8px 10px", borderRadius: 10, background: "var(--surface-2, rgba(0,0,0,.03))", border: "1px solid var(--line, rgba(0,0,0,.08))" };
const tileLabel = { fontSize: 11.5, color: "var(--text-2)", lineHeight: 1.2 };
const tileValue = { fontSize: 17, fontWeight: 700, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" };
const bar = { height: 6, borderRadius: 999, background: "var(--track, rgba(0,0,0,.08))", overflow: "hidden" };
const statusColor = (pct) => (pct === null || pct === undefined ? "var(--c-muted, #64748b)" : pct >= 100 ? "var(--c-won, #15803d)" : pct >= 60 ? "var(--c-leads, #2563eb)" : "var(--c-warn, #b45309)");

// the numbers of one polo card: the month goal, enrollments, fee paid, consultants and leads without owner
export const PoloNumbers = ({ stats, loading }) => {
  if (loading) return <Skeleton height={86} style={{ borderRadius: 10 }} />;
  if (!stats) return null;
  const g = stats.goal;
  const pct = g ? Math.min(100, Math.max(0, Number(g.pct) || 0)) : 0;
  return (
    <div data-testid={`polo-numbers-${stats.id}`} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {g ? (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5, marginBottom: 4 }}>
            <span style={{ color: "var(--text-2)" }}>Meta do mês</span>
            <span style={{ fontWeight: 650, fontVariantNumeric: "tabular-nums" }}>{g.done} de {g.target}{g.pct !== null && g.pct !== undefined ? ` · ${Math.round(g.pct)}%` : ""}</span>
          </div>
          <div style={bar} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Meta do mês">
            <div style={{ width: `${pct}%`, height: "100%", background: statusColor(g.pct) }} />
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>Sem meta para este mês</div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        <div style={tile}><div style={tileLabel}>Matrículas</div><div style={tileValue}>{stats.enrollments || 0}</div></div>
        <div style={tile}><div style={tileLabel}>Taxa paga</div><div style={tileValue}>{money(stats.feePaid)}</div></div>
        <div style={tile}><div style={tileLabel}>Consultores</div><div style={tileValue}>{stats.consultants || 0}</div></div>
        <div style={tile}><div style={tileLabel}>Leads sem dono</div><div style={{ ...tileValue, color: stats.unowned ? "var(--c-warn, #b45309)" : undefined }}>{stats.unowned || 0}</div></div>
      </div>
    </div>
  );
};

const Funnel = ({ funnel }) => {
  if (!funnel.length) return <EmptyState title="Nenhum lead em aberto" text="Os leads em negociação deste polo aparecem aqui, por etapa." />;
  const max = Math.max(...funnel.map((f) => f.count), 1);
  const pipelines = [...new Set(funnel.map((f) => f.pipeline || ""))];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {pipelines.map((name) => (
        <div key={name || "-"}>
          {pipelines.length > 1 && <div style={{ fontSize: 12.5, fontWeight: 650, marginBottom: 6 }}>{name || "Funil principal"}</div>}
          {funnel.filter((f) => (f.pipeline || "") === name).map((f) => (
            <div key={f.stageId} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "2px 8px", marginBottom: 8 }}>
              <span style={{ fontSize: 13, overflowWrap: "anywhere" }}>{f.name}</span>
              <span style={{ fontSize: 13, fontWeight: 650, fontVariantNumeric: "tabular-nums" }}>{f.count}</span>
              <div style={{ ...bar, gridColumn: "1 / -1" }}>
                <div style={{ width: `${(f.count / max) * 100}%`, height: "100%", background: f.color || "var(--c-leads, #2563eb)" }} />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

const Ranking = ({ ranking }) => {
  if (!ranking.length) return <EmptyState title="Nenhum consultor neste polo" text="Escolha a equipe comercial no botão Equipe do polo." />;
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      {ranking.map((r, i) => (
        <li key={r.userId} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 10, border: "1px solid var(--line, rgba(0,0,0,.08))" }}>
          <span style={{ width: 22, flex: "none", textAlign: "center", fontWeight: 700, color: "var(--text-2)", fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14, overflowWrap: "anywhere" }}>{r.name}{r.paused && <span style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 600, color: "var(--c-warn, #b45309)" }}>Pausado</span>}</div>
            <div style={{ fontSize: 12, color: "var(--text-2)" }}>{r.portfolio} em aberto na carteira</div>
          </div>
          <div style={{ textAlign: "right", flex: "none" }}>
            <div style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{r.enrollments} {r.enrollments === 1 ? "matrícula" : "matrículas"}</div>
            <div style={{ fontSize: 12, color: "var(--text-2)", fontVariantNumeric: "tabular-nums" }}>{money(r.feePaid)}</div>
          </div>
        </li>
      ))}
    </ol>
  );
};

// the detail of a polo, in a side panel (full width on the phone)
export const PoloDetail = ({ open, polo, month, monthLabel, onClose }) => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    if (!polo) return;
    setFailed(false);
    setData(null);
    api.get(`/team/polos/${polo.id}`, { params: { month } })
      .then(({ data: d }) => setData(d))
      .catch(() => setFailed(true));
  }, [polo, month]);
  useEffect(() => { if (open) load(); }, [open, load]);
  return (
    <Drawer anchor="right" open={open} onClose={onClose} PaperProps={{ style: { width: "min(460px, 100vw)", maxWidth: "100vw" } }}>
      {polo && (
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h6" style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{polo.name}</Typography>
              <div style={{ fontSize: 13, color: "var(--text-2)" }}>{monthLabel || month}</div>
            </div>
            <IconButton aria-label="Fechar" size="small" onClick={onClose}><CloseIcon /></IconButton>
          </div>
          {failed && <ErrorState title="Não foi possível carregar o polo." onRetry={load} />}
          {!failed && !data && (
            <div data-testid="polo-detail-loading" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Skeleton height={56} /><Skeleton height={56} /><Skeleton height={120} />
            </div>
          )}
          {data && (
            <>
              <section>
                <Typography variant="subtitle2" gutterBottom>Ranking dos consultores no mês</Typography>
                <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 8 }}>Só contam os leads deste polo.</div>
                <Ranking ranking={data.ranking || []} />
              </section>
              <section>
                <Typography variant="subtitle2" gutterBottom>Leads em aberto por etapa</Typography>
                <Funnel funnel={data.funnel || []} />
              </section>
            </>
          )}
        </div>
      )}
    </Drawer>
  );
};
