import React, { useCallback, useEffect, useState } from "react";
import { Button, MenuItem, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { ErrorState } from "../../components/ui";
import BrandLoader from "../../components/BrandLoader";
import { downloadFile } from "../../utils/saveBlob";
import { SetCard } from "./ui";

// Configurações > Clientes da revenda > Cobrança (ESP-018, só o dono da revenda): mensalidade de cada cliente (valor por polo, mínimo de polos,
// vencimento, pagador), a apuração do mês (taxas, a taxa da plataforma por repasse e a faturar, estornos, mensalidade, total, situação; CSV) e as faturas
// cobradas na conta Efí do dono. Com 30 dias de atraso a suspensão só acontece depois da confirmação aqui.
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const lastMonth = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };

export const BillingForm = ({ cliente, onSaved }) => {
  const [f, setF] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get(`/revenda/clientes/${cliente}/cobranca`).then(({ data }) => setF(data || { plano: "basico", valorPorPolo: "", minimoPolos: 1, diaVencimento: 10, pagadorNome: "", pagadorDocumento: "", pagadorEmail: "", responsavelNome: "" })).catch(() => setFailed(true));
  }, [cliente]);
  useEffect(() => { load(); }, [load]);
  if (failed && !f) return <ErrorState compact title="Não foi possível carregar a cobrança." onRetry={load} />;
  if (!f) return <BrandLoader size={28} />;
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
      <TextField size="small" variant="outlined" label="Responsável (nome no aviso)" value={f.responsavelNome || ""} onChange={set("responsavelNome")} />
      <Button variant="contained" color="primary" onClick={save} disabled={busy} style={{ height: 40 }}>{busy ? "Salvando…" : "Salvar"}</Button>
    </div>
  );
};

// the e-mail to a client 15 days late (decision of the owner): off unless RESELLER_LATE_MAIL_CLIENT=on; the owner edits the text and sees an
// example before turning it on. The owner gets his own e-mail whenever the billing is on.
export const LateNotice = () => {
  const [t, setT] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setError(false);
    api.get("/revenda/aviso-atraso").then(({ data }) => setT(data)).catch(() => setError(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorState onRetry={load} />;
  if (!t) return <BrandLoader size={28} />;
  const set = (k) => (e) => { const v = e.target.value; setT((x) => ({ ...x, [k]: v })); };
  const save = async () => {
    setBusy(true);
    try { const { data } = await api.put("/revenda/aviso-atraso", { assunto: t.assunto, corpo: t.corpo, suporte: t.suporte }); setT(data); toast.success("Aviso de atraso salvo."); } catch (err) { toastError(err); }
    setBusy(false);
  };
  return (
    <SetCard title="Aviso de atraso ao cliente (e-mail)" sub="Sai com 15 dias de atraso para o e-mail de cobrança do cliente. Você recebe o seu aviso por e-mail e no sino.">
      <Typography variant="body2" style={{ marginBottom: 8, color: t.ligado ? "var(--c-won)" : "var(--c-warn)" }}>
        {t.ligado ? "Ligado: o cliente recebe este e-mail." : "Desligado: o cliente não recebe nada. Para ligar, aprove o texto e defina RESELLER_LATE_MAIL_CLIENT=on no servidor."}
      </Typography>
      <div style={{ display: "grid", gap: 8 }}>
        <TextField size="small" variant="outlined" label="Assunto" value={t.assunto} onChange={set("assunto")} inputProps={{ maxLength: 150 }} />
        <TextField size="small" variant="outlined" label="Texto" value={t.corpo} onChange={set("corpo")} multiline minRows={4} inputProps={{ maxLength: 3000 }} />
        <TextField size="small" variant="outlined" label="Contato de suporte ({{suporte}})" value={t.suporte} onChange={set("suporte")} inputProps={{ maxLength: 160 }} />
        <Typography variant="caption" color="textSecondary">Campos: {t.campos.map((c) => `{{${c}}}`).join(", ")}.</Typography>
        <div>
          <Button variant="contained" color="primary" onClick={save} disabled={busy} style={{ height: 40 }}>{busy ? "Salvando…" : "Salvar"}</Button>
          <Button onClick={() => setT((x) => ({ ...x, assunto: x.padrao.assunto, corpo: x.padrao.corpo }))} style={{ marginLeft: 8, height: 40 }}>Voltar ao texto sugerido</Button>
        </div>
        <Typography variant="caption" color="textSecondary">Exemplo (depois de salvar, com dados fictícios):</Typography>
        <div style={{ border: "1px solid rgba(128,128,128,.3)", borderRadius: 8, padding: 10, fontSize: 13.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          <b>{t.exemplo.assunto}</b>{"\n\n"}{t.exemplo.corpo}
        </div>
      </div>
    </SetCard>
  );
};

const ResellerBilling = ({ hideNotice = false }) => {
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
    <>
    <SetCard title="Cobrança dos clientes" sub="Mensalidade por polo + a taxa da plataforma que não veio pelo repasse da Efí − estornos. Só contagens e valores, nenhum aluno.">
      {data && !data.cobrancaLigada && (
        <Typography variant="body2" style={{ marginBottom: 8, color: "var(--c-warn)" }}>A geração de faturas está desligada neste servidor (RESELLER_BILLING). A apuração aparece mesmo assim.</Typography>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <TextField size="small" variant="outlined" type="month" label="Mês" value={mes} InputLabelProps={{ shrink: true }} onChange={(e) => { const v = e.target.value; if (v) setMes(v); }} />
        <Button variant="outlined" onClick={exportCsv}>Exportar CSV</Button>
        {data && data.cobrancaLigada && <Button variant="contained" color="primary" disabled={busy} onClick={generate}>{busy ? "Gerando…" : `Gerar faturas de ${mes}`}</Button>}
      </div>
      {!data ? <BrandLoader size={28} /> : data.clientes.length === 0 ? (
        <Typography variant="body2" color="textSecondary">Nenhum cliente ainda.</Typography>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead>
              <tr style={{ textAlign: "left" }}>
                {["Cliente", "Polos", "Taxas pagas", "Taxa por repasse", "Taxa a faturar", "Estornos", "Mensalidade", "Total", "Situação", ""].map((h) => <th key={h} style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.clientes.map((c) => (
                <React.Fragment key={c.cliente}>
                  <tr style={{ borderTop: "1px solid rgba(128,128,128,.2)" }}>
                    <td style={{ padding: "6px 8px" }}><b>{c.cliente}</b>{!c.ambienteRespondeu && <Typography variant="caption" display="block" style={{ color: "var(--c-lost)" }}>ambiente não respondeu</Typography>}{c.wallet && <WalletLine wallet={c.wallet} />}</td>
                    <td style={{ padding: "6px 8px" }}>{c.polos ?? "—"}</td>
                    <td style={{ padding: "6px 8px" }}>{c.taxasPagas} ({brl(c.valorTaxasPagas)})</td>
                    <td style={{ padding: "6px 8px" }}>{brl(c.viaSplit)}</td>
                    <td style={{ padding: "6px 8px" }}>{brl(c.aFaturar)}</td>
                    <td style={{ padding: "6px 8px" }}>{c.estornos ? `− ${brl(c.estornos)}` : "—"}{c.estornosAConferir && c.estornosAConferir.quantidade > 0 && <Typography variant="caption" display="block" style={{ color: "var(--c-warn)" }}>{c.estornosAConferir.quantidade} a conferir ({brl(c.estornosAConferir.taxa)}), sem crédito: marcado pelo cliente, não confirmado pela Efí</Typography>}</td>
                    <td style={{ padding: "6px 8px" }}>{c.configurado ? brl(c.mensalidade) : <i>configurar</i>}</td>
                    <td style={{ padding: "6px 8px", fontWeight: 700 }}>{brl(c.total)}</td>
                    <td style={{ padding: "6px 8px" }}>{c.situacao}{c.fatura && c.fatura.lastError ? <Typography variant="caption" display="block" style={{ color: "var(--c-lost)" }}>{c.fatura.lastError}</Typography> : null}</td>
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
    {!hideNotice && <LateNotice />}
    </>
  );
};

// Segurança S-C3: the Wallet ID the client's environment uses for the platform fee (only its end) and whether Efí accepted it
const WALLET_TEXT = { conferido: "aceito pela Efí", recusado: "recusado pela Efí", nao_conferido: "ainda não conferido na Efí", sem_wallet: "sem Wallet ID: a taxa da plataforma vai para a fatura" };
export const WalletLine = ({ wallet }) => (
  <Typography variant="caption" display="block" style={{ color: wallet.situacao === "conferido" ? undefined : "var(--c-lost)" }}>
    {wallet.final ? `Wallet …${wallet.final}: ` : ""}{WALLET_TEXT[wallet.situacao] || wallet.situacao}
  </Typography>
);

export default ResellerBilling;
