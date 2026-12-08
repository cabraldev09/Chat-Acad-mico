import React, { useContext, useEffect, useState } from "react";
import { Redirect } from "react-router-dom";
import { Eye, MessageCircle, Send, Globe } from "lucide-react";
import { MenuItem, TextField } from "@material-ui/core";

import MainContainer from "../../components/MainContainer";
import StatsHubBar, { hubHome } from "../../components/StatsHub";
import { GlowPanel, GlowStat } from "../../components/peak";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";

// Estatísticas → Site (administration only): how the public sales page (/site) is doing and the demonstration requests it brought.
// The counting has numbers per day and origin only (backend controllers/SiteController.ts); a request is not a lead of the enrollment CRM.

const PERIODS = [[7, "7 dias"], [30, "30 dias"], [90, "90 dias"]];
const STATUS = [["new", "Novo"], ["contacted", "Em contato"], ["done", "Concluído"]];
const n = (v) => Number(v || 0).toLocaleString("pt-BR");
const when = (d) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const waOf = (phone, name) => `https://wa.me/${String(phone).replace(/\D/g, "")}?text=${encodeURIComponent(`Olá, ${String(name).split(" ")[0]}! Recebemos o seu pedido de demonstração da Plataforma Ingressa.`)}`;

const Requests = () => {
  const [filter, setFilter] = useState("open");
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(0);
  const load = () => {
    setFailed(false);
    const status = filter === "open" ? "new" : filter === "all" ? "" : filter;
    return api.get("/site/demo-requests", { params: { status } }).then(({ data: d }) => setData(d)).catch((e) => { setFailed(true); toastError(e); });
  };
  useEffect(() => { setData(null); load(); }, [filter]);
  const change = async (row, status) => {
    setBusy(row.id);
    try { await api.put(`/site/demo-requests/${row.id}`, { status }); await load(); } catch (e) { toastError(e); }
    setBusy(0);
  };
  const action = (
    <TextField select size="small" variant="outlined" value={filter} onChange={(e) => { const value = e.target.value; setFilter(value); }} style={{ minWidth: 150 }} inputProps={{ "aria-label": "Mostrar" }}>
      <MenuItem value="open">Novos</MenuItem>
      <MenuItem value="contacted">Em contato</MenuItem>
      <MenuItem value="done">Concluídos</MenuItem>
      <MenuItem value="all">Todos</MenuItem>
    </TextField>
  );
  const rows = data ? data.rows : [];
  return (
    <GlowPanel id="demo-requests" title="Pedidos de demonstração" sub={data ? `${n(data.open)} novo(s) para atender. Os pedidos ficam fora do CRM de matrículas.` : "Os pedidos ficam fora do CRM de matrículas."}
      action={action} loading={!data && !failed} error={failed} onRetry={load} empty={!!data && rows.length === 0} emptyText="Nenhum pedido aqui.">
      <div style={{ display: "grid", gap: 10 }}>
        {rows.map((r) => (
          <div key={r.id} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", borderTop: "1px solid rgba(128,128,128,.18)", paddingTop: 10 }}>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{r.name} · {r.institution}</div>
              <div style={{ fontSize: 13, opacity: 0.75, overflowWrap: "anywhere" }}>{when(r.createdAt)} · origem {r.source}{r.email ? ` · ${r.email}` : ""}</div>
              {r.message ? <div style={{ fontSize: 14, marginTop: 4, overflowWrap: "anywhere" }}>{r.message}</div> : null}
            </div>
            <a className="gv-btn" href={waOf(r.phone, r.name)} target="_blank" rel="noopener noreferrer" style={{ height: 40, display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Abrir no WhatsApp</a>
            <TextField select size="small" variant="outlined" value={r.status} disabled={busy === r.id} onChange={(e) => { const value = e.target.value; change(r, value); }} style={{ minWidth: 140 }} inputProps={{ "aria-label": `Situação do pedido de ${r.name}` }}>
              {STATUS.map(([k, label]) => <MenuItem key={k} value={k}>{label}</MenuItem>)}
            </TextField>
          </div>
        ))}
      </div>
    </GlowPanel>
  );
};

const SiteStats = () => {
  const { user } = useContext(AuthContext);
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState(null);
  const [again, setAgain] = useState(0);
  const admin = isStrictAdmin(user);
  useEffect(() => {
    if (!admin) return;
    setStats(null);
    api.get("/site/stats", { params: { days } }).then(({ data }) => setStats(data)).catch((e) => { setStats(false); toastError(e); });
  }, [days, again, admin]);
  if (!admin) return <Redirect to={hubHome(user)} />;
  const t = stats ? stats.totals : null;
  return (
    <MainContainer>
      <div className="gv-plain" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 2px 24px" }}>
        <StatsHubBar />
        <div className="gv-head" style={{ marginBottom: 20 }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1>Site</h1>
            <p>Visitas da página de vendas, cliques em "Solicitar demonstração" e os pedidos que chegaram. Só números: o site não guarda quem visitou.</p>
          </div>
          <TextField select size="small" variant="outlined" label="Período" value={days} onChange={(e) => { const value = Number(e.target.value); setDays(value); }} style={{ minWidth: 130 }}>
            {PERIODS.map(([d, label]) => <MenuItem key={d} value={d}>{label}</MenuItem>)}
          </TextField>
        </div>
        {stats === false && <GlowPanel error onRetry={() => setAgain((x) => x + 1)} />}
        {stats === null && <div className="pk-grid" style={{ marginBottom: 16 }} aria-busy="true">{[0, 1, 2, 3].map((i) => <GlowStat key={i} id={`load-${i}`} label="Carregando" loading />)}</div>}
        {stats && (
          <>
            <div className="pk-grid" style={{ marginBottom: 16 }}>
              <GlowStat id="visits" icon={Eye} label="Visitas" value={n(t.visit)} hint={`Últimos ${stats.days} dias`} />
              <GlowStat id="clicks" icon={MessageCircle} label="Cliques em demonstração" value={n(t.demo_click)} hint="Botões que abrem o WhatsApp" />
              <GlowStat id="sent" icon={Send} label="Pedidos pelo formulário" value={n(t.demo_sent)} hint={`Últimos ${stats.days} dias`} />
              <GlowStat id="rate" icon={Globe} label="Pedidos por visita" value={`${String(t.rate).replace(".", ",")}%`} hint="Pedidos sobre visitas" />
            </div>
            <div style={{ marginBottom: 16 }}>
              <GlowPanel id="sources" title="De onde vieram" sub="Pela origem do link (utm_source). Sem origem: direto." empty={stats.sources.length === 0} emptyText="Nenhuma visita no período.">
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }} className="pk-stack">
                    <thead><tr style={{ textAlign: "left", opacity: 0.75 }}><th style={{ padding: "6px 8px" }}>Origem</th><th style={{ padding: "6px 8px" }}>Visitas</th><th style={{ padding: "6px 8px" }}>Cliques</th><th style={{ padding: "6px 8px" }}>Pedidos</th></tr></thead>
                    <tbody>
                      {stats.sources.map((s) => (
                        <tr key={s.source} style={{ borderTop: "1px solid rgba(128,128,128,.18)" }}>
                          <td style={{ padding: "8px", fontWeight: 600 }} data-main="1">{s.source}</td><td style={{ padding: "8px" }} data-label="Visitas">{n(s.visit)}</td><td style={{ padding: "8px" }} data-label="Cliques">{n(s.demo_click)}</td><td style={{ padding: "8px" }} data-label="Pedidos">{n(s.demo_sent)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </GlowPanel>
            </div>
          </>
        )}
        <Requests />
      </div>
    </MainContainer>
  );
};

export default SiteStats;
