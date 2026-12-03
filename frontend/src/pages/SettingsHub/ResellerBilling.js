import React, { useCallback, useEffect, useState } from "react";
import { Button, MenuItem, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { ErrorState } from "../../components/ui";
import { downloadFile } from "../../utils/saveBlob";
import { SetCard } from "./ui";

// Configurações > Clientes da revenda > Cobrança (ESP-018, só o administrador): mensalidade de cada cliente (valor por polo, mínimo de polos,
// vencimento, pagador), a apuração do mês (taxas, 5% por split e a faturar, estornos, mensalidade, total, situação; CSV) e as faturas
// cobradas na conta Efí do dono. Com 30 dias de atraso a suspensão só acontece depois da confirmação aqui.
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const lastMonth = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };

const BillingForm = ({ cliente, onSaved }) => {
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get(`/revenda/clientes/${cliente}/cobranca`).then(({ data }) => setF(data || { plano: "basico", valorPorPolo: "", minimoPolos: 1, diaVencimento: 10, pagadorNome: "", pagadorDocumento: "", pagadorEmail: "" })).catch(toastError);
  }, [cliente]);
  if (!f) return <Typography variant="body2" color="textSecondary">Carregando…</Typography>;
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); };
  const save = async () => {
    setBusy(true);
    try { await api.put(`/revenda/clientes/${cliente}/cobranca`, f); toast.success(`Cobrança de ${cliente} salva.`); if (onSaved) onSaved(); } catch (err) { toastError(err); }
    setBusy(false);
  };
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start", margin: "8px 0 4px" }}>
      <TextField select size="small" variant="outlined" label="Plano" value={f.plano || "basico"} onChange={set("plano")} style={{ minWidth: 120 }}>
        <MenuItem value="basico">Básico</MenuItem><MenuItem value="completo">Completo</MenuItem>
      </TextField>
      <TextField size="small" variant="outlined" label="Valor por polo (R$)" type="number" value={f.valorPorPolo} onChange={set("valorPorPolo")} style={{ width: 150 }} />
      <TextField size="small" variant="outlined" label="Mínimo de polos" type="number" value={f.minimoPolos} onChange={set("minimoPolos")} style={{ width: 130 }} />
      <TextField size="small" variant="outlined" label="Dia do vencimento" type="number" value={f.diaVencimento} onChange={set("diaVencimento")} style={{ width: 130 }} />
      <TextField size="small" variant="outlined" label="Pagador (razão social)" value={f.pagadorNome || ""} onChange={set("pagadorNome")} />
      <TextField size="small" variant="outlined" label="CNPJ ou CPF do pagador" value={f.pagadorDocumento || ""} onChange={set("pagadorDocumento")} />
      <TextField size="small" variant="outlined" label="E-mail de cobrança" value={f.pagadorEmail || ""} onChange={set("pagadorEmail")} />
      <Button variant="contained" color="primary" onClick={save} disabled={busy} style={{ height: 40 }}>{busy ? "Salvando…" : "Salvar"}</Button>
    </div>
  );
};

const ResellerBilling = () => {
  const [mes, setMes] = useState(lastMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setError(false);
    api.get("/revenda/apuracao", { params: { mes } }).then(({ data: d }) => setData(d)).catch(() => setError(true));
  }, [mes]);
  useEffect(() => { load(); }, [load]);

  const generate = async () => {
    setBusy(true);
    try {
      const { data: d } = await api.post("/revenda/faturas/gerar", { mes });
      toast.success(`Faturas de ${mes}: ${d.criadas} geradas${d.semValor ? `, ${d.semValor} sem valor` : ""}${d.puladas.length ? `; ficaram de fora: ${d.puladas.join(", ")}` : ""}.`);
      load();
    } catch (err) { toastError(err); }
    setBusy(false);
  };
  const exportCsv = async () => {
    try { await downloadFile("/revenda/apuracao", { mes, formato: "csv" }, `apuracao-revenda-${mes}.csv`); } catch (err) { toastError(err); }
  };
  const suspend = async (c) => {
    const ok = await confirmDialog({ title: `Suspender ${c.cliente} por falta de pagamento?`, message: "O endereço do cliente passa a mostrar \"Ambiente suspenso\". Nada é apagado; quando a fatura for paga, o ambiente volta sozinho.", confirmText: "Suspender", tone: "danger" });
    if (!ok) return;
    try { const { data: d } = await api.post(`/revenda/faturas/${c.fatura.id}/suspender`); toast.success(d.aviso); load(); } catch (err) { toastError(err); }
  };

  if (error) return <ErrorState onRetry={load} />;
  return (
    <SetCard title="Cobrança dos clientes" sub="Mensalidade por polo + 5% das taxas de matrícula que não vieram pelo repasse da Efí − estornos. Só contagens e valores, nenhum aluno.">
      {data && !data.cobrancaLigada && (
        <Typography variant="body2" style={{ marginBottom: 8, color: "#b45309" }}>A geração de faturas está desligada neste servidor (RESELLER_BILLING). A apuração aparece mesmo assim.</Typography>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <TextField size="small" variant="outlined" type="month" label="Mês" value={mes} InputLabelProps={{ shrink: true }} onChange={(e) => { const v = e.target.value; if (v) setMes(v); }} />
        <Button variant="outlined" onClick={exportCsv}>Exportar CSV</Button>
        {data && data.cobrancaLigada && <Button variant="contained" color="primary" disabled={busy} onClick={generate}>{busy ? "Gerando…" : `Gerar faturas de ${mes}`}</Button>}
      </div>
      {!data ? <Typography variant="body2" color="textSecondary">Carregando…</Typography> : data.clientes.length === 0 ? (
        <Typography variant="body2" color="textSecondary">Nenhum cliente ainda.</Typography>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead>
              <tr style={{ textAlign: "left" }}>
                {["Cliente", "Polos", "Taxas pagas", "5% por split", "5% a faturar", "Estornos", "Mensalidade", "Total", "Situação", ""].map((h) => <th key={h} style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.clientes.map((c) => (
                <React.Fragment key={c.cliente}>
                  <tr style={{ borderTop: "1px solid rgba(128,128,128,.2)" }}>
                    <td style={{ padding: "6px 8px" }}><b>{c.cliente}</b>{!c.ambienteRespondeu && <Typography variant="caption" display="block" style={{ color: "#dc2626" }}>ambiente não respondeu</Typography>}</td>
                    <td style={{ padding: "6px 8px" }}>{c.polos ?? "—"}</td>
                    <td style={{ padding: "6px 8px" }}>{c.taxasPagas} ({brl(c.valorTaxasPagas)})</td>
                    <td style={{ padding: "6px 8px" }}>{brl(c.viaSplit)}</td>
                    <td style={{ padding: "6px 8px" }}>{brl(c.aFaturar)}</td>
                    <td style={{ padding: "6px 8px" }}>{c.estornos ? `− ${brl(c.estornos)}` : "—"}</td>
                    <td style={{ padding: "6px 8px" }}>{c.configurado ? brl(c.mensalidade) : <i>configurar</i>}</td>
                    <td style={{ padding: "6px 8px", fontWeight: 700 }}>{brl(c.total)}</td>
                    <td style={{ padding: "6px 8px" }}>{c.situacao}{c.fatura && c.fatura.lastError ? <Typography variant="caption" display="block" style={{ color: "#dc2626" }}>{c.fatura.lastError}</Typography> : null}</td>
                    <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>
                      <Button size="small" onClick={() => setEditing(editing === c.cliente ? null : c.cliente)}>{editing === c.cliente ? "Fechar" : "Mensalidade"}</Button>
                      {c.fatura && c.fatura.billetLink && <Button size="small" href={c.fatura.billetLink} target="_blank" rel="noopener noreferrer">Boleto</Button>}
                      {c.fatura && c.fatura.suspendSuggestedAt && !c.fatura.suspendedAt && <Button size="small" variant="outlined" onClick={() => suspend(c)}>Suspender</Button>}
                    </td>
                  </tr>
                  {editing === c.cliente && <tr><td colSpan={10}><BillingForm cliente={c.cliente} onSaved={load} /></td></tr>}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SetCard>
  );
};

export default ResellerBilling;
