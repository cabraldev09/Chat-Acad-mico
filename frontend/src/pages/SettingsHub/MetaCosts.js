import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, RefreshCw } from "lucide-react";

import { BarsChart } from "../../components/charts";
import { SectionCard } from "../../components/ui";
import StatTile from "../../components/ui/StatTile";
import api from "../../services/api";
import toastError from "../../errors/toastError";

// Configurações → Custos da API oficial: what the Meta really charged (its own pricing analytics), by day, kind of message and number.
// The screen refreshes by itself every 5 minutes while open; "Atualizar agora" asks the Meta again.
const iso = (d) => d.toLocaleDateString("en-CA");
const PERIODS = [
  ["mes", "Este mês", () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(d)]; }],
  ["hoje", "Hoje", () => [iso(new Date()), iso(new Date())]],
  ["7", "7 dias", () => [iso(new Date(Date.now() - 6 * 864e5)), iso(new Date())]],
  ["30", "30 dias", () => [iso(new Date(Date.now() - 29 * 864e5)), iso(new Date())]],
  ["anterior", "Mês passado", () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0))]; }],
];
const card = { border: "1px solid var(--line)", borderRadius: "var(--radius-card)", background: "var(--surface)", padding: 16, minWidth: 0 };
const cell = { padding: "8px 10px", borderBottom: "1px solid var(--line)", fontSize: 13, textAlign: "left", fontVariantNumeric: "tabular-nums" };
const th = { ...cell, fontSize: 12, fontWeight: 700, color: "var(--text-2)", background: "var(--surface-2)" };
const CATEGORY = { MARKETING: "Marketing", UTILITY: "Utilidade", AUTHENTICATION: "Autenticação", SERVICE: "Respostas (24 h)", SEM_CATEGORIA: "Antes da separação por categoria" };
const reais = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// the estimate of the month against the cap of the month (Limites e orçamento), always this month whatever the period chosen
function MonthCap({ month, onLimits }) {
  const pct = month.pct === null ? null : Math.min(100, month.pct);
  const tone = month.pct >= 100 ? "var(--c-lost)" : month.pct >= 80 ? "var(--c-warn)" : "var(--brand)";
  return (
    <div style={{ ...card, display: "grid", gap: 8 }} aria-label="Teto do mês">
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>Este mês no WhatsApp oficial</div>
        <span style={{ flex: 1 }} />
        {onLimits && <button type="button" onClick={onLimits} style={{ border: 0, background: "transparent", padding: 0, color: "var(--brand)", font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Ajustar o teto</button>}
      </div>
      <div style={{ fontSize: 24, fontWeight: 700, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" }}>
        {reais(month.spentUsd * month.usdBrl)}
        <span style={{ fontSize: 14, fontWeight: 500, color: "var(--text-2)" }}>{month.capUsd ? ` de ${reais(month.capUsd * month.usdBrl)} do teto` : " (sem teto definido)"}</span>
      </div>
      {pct !== null && (
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Uso do teto do mês" style={{ height: 8, borderRadius: 999, background: "var(--surface-2)", overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", background: tone, borderRadius: 999 }} />
        </div>
      )}
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12.5, color: "var(--text-2)" }}>
        {month.byCategory.length ? month.byCategory.map((c) => <span key={c.category}>{CATEGORY[c.category] || c.category}: {c.messages.toLocaleString("pt-BR")} · {reais(c.usd * month.usdBrl)}</span>) : <span>Nenhum envio pago neste mês.</span>}
      </div>
      <div style={{ fontSize: 12, color: "var(--text-2)" }}>Estimativa do sistema pela categoria de cada modelo, com o dólar a {reais(month.usdBrl)}. Cada número oficial tem 1.000 respostas grátis por mês.</div>
    </div>
  );
}

export default function MetaCosts({ onLimits }) {
  const [period, setPeriod] = useState("mes");
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  // the first read of a period failed: said on the screen, with "Tentar de novo" (a later automatic refresh that fails keeps the numbers shown)
  const [failed, setFailed] = useState(false);
  const load = useCallback(async (fresh) => {
    const [from, to] = PERIODS.find((p) => p[0] === period)[2]();
    setBusy(true);
    setFailed(false);
    try { const { data: d } = await api.get("/meta/costs", { params: { from, to, ...(fresh ? { fresh: 1 } : {}) } }); setData(d); } catch (err) { toastError(err); setFailed(true); }
    setBusy(false);
  }, [period]);
  useEffect(() => { setData(null); load(false); const t = setInterval(() => load(true), 5 * 60 * 1000); return () => clearInterval(t); }, [load]);

  const money = (v) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: data?.currency || "USD" }).format(v || 0);
  const failing = (data?.accounts || []).filter((a) => !a.ok);
  const paid = data ? data.volume - data.freeVolume : 0;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div className="ui-tabs" role="tablist" aria-label="Período" style={{ marginLeft: 0 }}>
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} className={`ui-tabs__btn${period === k ? " is-on" : ""}`} onClick={() => setPeriod(k)}>{l}</button>)}
        </div>
        <span style={{ flex: 1 }} />
        {data && <span style={{ fontSize: 12, color: "var(--text-2)" }}>Lido na Meta às {new Date(data.updatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
        <button type="button" onClick={() => load(true)} disabled={busy} style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 36, border: "1px solid var(--line-strong)", background: "var(--surface)", color: "var(--text-1)", borderRadius: "var(--radius-ctl)", padding: "0 12px", font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
          <RefreshCw size={14} className={busy ? "ui-spin" : undefined} /> Atualizar agora
        </button>
      </div>

      {failing.map((a) => (
        <div key={`${a.wabaId}-${a.connections.join()}`} role="alert" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 14px", borderRadius: 10, border: "1px solid var(--note-warn-line)", background: "var(--note-warn-bg)", color: "var(--note-warn-text)", fontSize: 13 }}>
          <AlertTriangle size={16} style={{ flex: "none", marginTop: 1 }} />
          <span><b>{a.connections.join(", ")}</b>: {a.error} <Link to="/connections">Abrir Conexões</Link></span>
        </div>
      ))}

      {data?.month && <MonthCap month={data.month} onLimits={onLimits} />}

      {!data && failed ? <SectionCard title="Gasto na Meta" error="Não foi possível consultar a Meta agora." errorText="Confira a conexão da API oficial em Conexões e tente de novo." onRetry={() => load(true)} />
        : !data ? <SectionCard title="Gasto na Meta" description="Consultando a Meta." loading />
        : !data.accounts.length ? (
        <SectionCard title="Gasto na Meta" empty emptyTitle="Nenhuma conexão da API oficial." emptyText="Os custos aparecem aqui quando houver um número da Meta em Conexões." />
      ) : (
        <>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))" }}>
            {[["Gasto no período", money(data.total)], ["Gasto hoje", money(data.today)], ["Modelos cobrados", paid.toLocaleString("pt-BR")], ["Gratuitas (janela de 24 h)", data.freeVolume.toLocaleString("pt-BR")]].map(([l, v]) => (
              <StatTile key={l} label={l} value={v} />
            ))}
          </div>
          {data.pricing && (
            <div style={card} aria-label="Como a Meta cobra">
              <div style={{ fontSize: 15, fontWeight: 700 }}>Como a Meta cobra</div>
              <ul style={{ margin: "8px 0 10px", paddingLeft: 18, fontSize: 13, display: "grid", gap: 4 }}>
                {data.pricing.rules.map((r) => <li key={r}>{r}</li>)}
              </ul>
              <div style={{ overflowX: "auto", border: "1px solid var(--line)", borderRadius: 10 }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }} className="pk-stack">
                  <thead><tr><th style={th}>Categoria</th><th style={th}>Tarifa por modelo ({data.pricing.country})</th><th style={th}>Modelos no período</th><th style={th}>Cobrado</th></tr></thead>
                  <tbody>
                    {data.pricing.rates.map((r) => {
                      const real = (data.byCategory || []).find((c) => String(c.category).toUpperCase() === r.category);
                      return (
                        <tr key={r.category}>
                          <td style={cell} data-main="1"><b>{r.label}</b><div style={{ fontSize: 12, color: "var(--text-2)", whiteSpace: "normal" }}>{r.note}</div></td>
                          <td style={cell} data-label={`Tarifa por modelo (${data.pricing.country})`}>{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(r.usd)}</td>
                          <td style={cell} data-label="Modelos no período">{real ? real.volume.toLocaleString("pt-BR") : 0}</td>
                          <td style={{ ...cell, fontWeight: 700 }} data-label="Cobrado">{money(real ? real.cost : 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-2)", marginTop: 6 }}>Tarifas de referência da tabela pública da Meta ({String(data.pricing.date).split("-").reverse().join("/")}), em dólar. Confira a tabela oficial antes de planejar campanhas; o valor cobrado de verdade é o que aparece nas colunas da Meta.</div>
            </div>
          )}
          {data.estimate && data.estimate.messages > 0 && (
            <div style={{ ...card, display: "grid", gap: 4 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>Estimado pelo sistema × cobrado pela Meta</div>
              <div style={{ fontSize: 13 }}>
                O sistema estimou <b>{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" }).format(data.estimate.usd)}</b> para {data.estimate.messages.toLocaleString("pt-BR")} envios no período (com os preços de Limites e orçamento, usados no orçamento do dia); a Meta cobrou <b>{money(data.total)}</b>.
                {data.estimate.unpriced > 0 && <> {data.estimate.unpriced} envio(s) sem tarifa não entraram na estimativa.</>}
              </div>
              {!data.estimate.sameCurrency && <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>A conta da Meta cobra em {data.currency}: a comparação com a estimativa em dólar é só uma referência.</div>}
              {data.estimate.suggestedRate !== null && <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>Pelo que a Meta cobrou, a tarifa média real ficou em US$ {String(data.estimate.suggestedRate).replace(".", ",")} por envio. Se estiver muito diferente da tarifa salva, ajuste o preço em Preços da Meta, logo acima.</div>}
            </div>
          )}
          <div style={card}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Gasto por dia</div>
            <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>Valores da própria Meta ({data.currency || "moeda da conta"}). A Meta consolida os números algumas vezes por hora.</div>
            {data.byDay.length ? (
              <div style={{ marginTop: 10 }} role="img" aria-label={`Gasto por dia: ${data.byDay.map((d) => `${d.date} ${money(d.cost)}`).join(", ")}`}>
                <BarsChart data={data.byDay.map((d) => ({ ...d, short: d.date.split("-").reverse().slice(0, 2).join("/") }))} xKey="short" keys={[["cost", "Gasto", "won"]]} height={180} />
              </div>
            ) : <div style={{ color: "var(--text-2)", fontSize: 13, marginTop: 10 }}>Sem cobranças no período.</div>}
          </div>
          <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            {[["Por categoria", data.byCategory.map((c) => [c.category, c.label, c.volume, c.cost])], ["Por número", data.byNumber.map((n) => [n.phone, n.name, n.volume, n.cost])]].map(([title, rows]) => (
              <div key={title} style={card}>
                <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{title}</div>
                <div style={{ overflowX: "auto", border: "1px solid var(--line)", borderRadius: 10 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }} className="pk-stack">
                    <thead><tr><th style={th}>{title === "Por número" ? "Número" : "Tipo"}</th><th style={th}>{title === "Por número" ? "Mensagens" : "Modelos"}</th><th style={th}>Gasto</th></tr></thead>
                    <tbody>
                      {rows.map(([k, l, v, c]) => <tr key={k}><td style={{ ...cell, overflowWrap: "anywhere" }} data-main="1">{l}</td><td style={cell} data-label={title === "Por número" ? "Mensagens" : "Modelos"}>{v.toLocaleString("pt-BR")}</td><td style={{ ...cell, fontWeight: 700 }} data-label="Gasto">{money(c)}</td></tr>)}
                      {!rows.length && <tr><td colSpan={3} style={{ ...cell, color: "var(--text-2)" }} data-main="1">Nada no período.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>
            Contas lidas: {data.accounts.filter((a) => a.ok).map((a) => `${a.name || a.wabaId} (${a.connections.join(", ")})`).join(" · ") || "nenhuma"}. Cada número tem 1.000 respostas grátis por mês dentro da janela de 24 h; modelos de marketing, utilidade e autenticação são cobrados por mensagem entregue.
          </div>
        </>
      )}
    </div>
  );
}
