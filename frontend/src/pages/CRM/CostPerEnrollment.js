import React, { useCallback, useEffect, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, TextField, makeStyles } from "@material-ui/core";
import { Pencil, Plus, Trash2, Wallet } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { EmptyNote, GlowPanel, GlowStat, SectionTitle, Switch } from "../../components/peak";
import { useUniversities } from "../../hooks/useUniversities";

// Estatísticas > Captação: the cost per enrollment of the period (administration and coordination). The ad spend is entered by hand per month;
// a spend for every polo is split by the share of new leads of each polo (the server computes everything: MarketingServices/CostPerEnrollment).
// With two or more universities, "Universidade" narrows everything to one of them (?institutionId=, on top of the polos of the coordination).

const useStyles = makeStyles((theme) => ({
  scroll: { overflowX: "auto", maxWidth: "100%", WebkitOverflowScrolling: "touch" },
  table: {
    width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 820,
    "& th": { textAlign: "right", fontWeight: 600, color: theme.palette.text.secondary, padding: "8px 10px", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" },
    "& td": { textAlign: "right", padding: "9px 10px", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
    "& th:first-child, & td:first-child": { textAlign: "left", whiteSpace: "normal", minWidth: 140 },
    "& tr:last-child td": { borderBottom: 0 },
  },
  strong: { fontWeight: 700 },
  // four groups do not fit side by side on a phone: they go to a second line
  head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12, "& .gv-switch": { flexWrap: "wrap", flexShrink: 1, maxWidth: "100%" } },
  spendRow: { display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: "1px solid var(--line)", flexWrap: "wrap", "&:first-of-type": { borderTop: 0 } },
  spendText: { flex: "1 1 220px", minWidth: 0, fontSize: 13 },
  spendSub: { color: theme.palette.text.secondary, fontSize: 12, overflowWrap: "anywhere" },
  fields: { display: "grid", gap: 14, paddingTop: 4 },
  paper: { width: "100%", maxWidth: 480, margin: theme.spacing(2) },
  small: { minWidth: 420 },
  waNote: { color: theme.palette.text.secondary, fontSize: 12.5, margin: "4px 0 12px" },
  waTitle: { fontSize: 13, fontWeight: 700, margin: "16px 0 6px" },
  university: { minWidth: 200, maxWidth: "100%", flex: "0 1 260px" },
}));

// "WhatsApp": what the official numbers cost in the period (Meta sends, in reais at the rate of Configurações), the free answers each number still
// has this month and the conversations that started from an ad
const WhatsAppCost = ({ wa, classes }) => {
  if (!wa) return <EmptyNote>Nada no período.</EmptyNote>;
  return (
    <>
      <div className="pk-grid">
        <GlowStat id="wa-spent" label="Gasto com a Meta" value={brl(wa.brl)} hint={`Cotação de US$ 1 = ${brl(wa.rate)}`} />
        <GlowStat id="wa-messages" label="Mensagens cobradas" value={nf(wa.messages)} hint="Enviadas pelos números oficiais" />
        <GlowStat id="wa-ads" label="Conversas de anúncio" value={nf(wa.fromAds)} hint="Começaram por um anúncio no período" />
      </div>
      <p className={classes.waNote}>O gasto é a estimativa da Meta para cada envio. O polo é o do lead da conversa.</p>
      <div className={classes.waTitle}>Por polo</div>
      {wa.byPolo.length ? (
        <div className={classes.scroll}>
          <table className={`${classes.table} ${classes.small}`}>
            <thead><tr><th>Polo</th><th>Mensagens</th><th>Gasto com a Meta</th><th>Conversas de anúncio</th></tr></thead>
            <tbody>
              {wa.byPolo.map((r) => (
                <tr key={r.key}><td className={classes.strong}>{r.name}</td><td>{nf(r.messages)}</td><td>{r.brl ? brl(r.brl) : "—"}</td><td>{nf(r.fromAds)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyNote>Nenhum envio pago nem conversa de anúncio no período.</EmptyNote>}
      <div className={classes.waTitle}>Por número oficial</div>
      {wa.byNumber.length ? (
        <div className={classes.scroll}>
          <table className={`${classes.table} ${classes.small}`}>
            <thead><tr><th>Número</th><th>Mensagens</th><th>Gasto com a Meta</th><th>Respostas grátis restantes no mês</th></tr></thead>
            <tbody>
              {wa.byNumber.map((r) => (
                <tr key={r.whatsappId}><td className={classes.strong}>{r.name}</td><td>{nf(r.messages)}</td><td>{r.brl ? brl(r.brl) : "—"}</td><td>{nf(r.freeAnswersLeft)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyNote>Nenhum número oficial enviou no período.</EmptyNote>}
    </>
  );
};

const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const money = (v) => (v === null || v === undefined ? "—" : brl(v));
const nf = (v) => Number(v || 0).toLocaleString("pt-BR");
const pctText = (v) => (v === null || v === undefined ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const monthText = (m) => { const [y, mm] = String(m || "").split("-"); return y && mm ? `${mm}/${y}` : m; };
const TABS = [["polo", "Polos"], ["channel", "Canais"], ["campaign", "Campanhas"], ["whatsapp", "WhatsApp"]];
const FIRST_COL = { polo: "Polo", channel: "Canal", campaign: "Campanha" };
const emptyForm = (month, institutionId = "") => ({ id: null, month, source: "", campaign: "", poloId: "", institutionId, amount: "", repeat: 1 });

const CostPerEnrollment = ({ from, to }) => {
  const classes = useStyles();
  const [data, setData] = useState(null);
  const [spends, setSpends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState("polo");
  const [polos, setPolos] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const universities = useUniversities();
  const many = universities.length > 1;
  const [institutionId, setInstitutionId] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    const params = { from, to, ...(institutionId ? { institutionId: Number(institutionId) } : {}) };
    Promise.all([
      api.get("/marketing/cost-per-enrollment", { params }),
      api.get("/marketing/spend", { params }),
    ])
      .then(([cost, list]) => { setData(cost.data); setSpends(Array.isArray(list.data) ? list.data : []); })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [from, to, institutionId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get("/polos").then(({ data: list }) => setPolos((Array.isArray(list) ? list : []).filter((p) => p.active !== false))).catch(() => {});
  }, []);

  const universityName = (id) => { const u = universities.find((x) => x.id === id); return u ? u.shortName || u.name : "Universidade do histórico"; };
  const poloName = (id) => (id ? (polos.find((p) => p.id === id) || {}).name || `Polo ${id}` : "Todos os polos");
  const field = (key) => (e) => { const value = e.target.value; setForm((f) => ({ ...f, [key]: value })); };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const body = { month: form.month, source: form.source, campaign: form.campaign, poloId: form.poloId || null, amount: form.amount, ...(many ? { institutionId: form.institutionId || null } : {}) };
      if (form.id) await api.put(`/marketing/spend/${form.id}`, body);
      else await api.post("/marketing/spend", { ...body, repeat: form.repeat });
      setForm(null);
      load();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (s) => {
    const ok = await confirmDialog({ title: "Apagar o gasto?", message: `${s.source} de ${monthText(s.month)}: ${brl(s.amount)}. O custo por matrícula é recalculado.`, confirmText: "Apagar", tone: "danger" });
    if (!ok) return;
    try {
      await api.delete(`/marketing/spend/${s.id}`);
      load();
    } catch (err) {
      toastError(err);
    }
  };

  const edit = (s) => setForm({ id: s.id, month: s.month, source: s.source, campaign: s.campaign || "", poloId: s.poloId || "", institutionId: s.institutionId || "", amount: String(s.amount).replace(".", ","), repeat: 1 });
  const channels = (data && data.channels) || [];
  const rows = data ? (tab === "polo" ? data.byPolo : tab === "channel" ? data.byChannel : tab === "campaign" ? data.byCampaign : []) || [] : [];
  const total = data && data.total;

  return (
    <>
      <SectionTitle title="Custo por matrícula" hint="Gasto em anúncios e custos do sistema por matrícula confirmada no período." style={{ marginTop: 26 }}
        action={<Button variant="contained" color="primary" disableElevation startIcon={<Plus size={16} />} onClick={() => setForm(emptyForm(String(to).slice(0, 7), institutionId))}>Lançar gasto</Button>} />

      {many && (
        <div className={classes.head}>
          <TextField id="cost-university" select label="Universidade" variant="outlined" size="small" value={institutionId} onChange={(e) => setInstitutionId(e.target.value)}
            SelectProps={{ native: true }} InputLabelProps={{ shrink: true }} className={classes.university}>
            <option value="">Todas as universidades</option>
            {universities.map((u) => <option key={u.id} value={u.id}>{u.shortName || u.name}</option>)}
          </TextField>
        </div>
      )}

      {failed ? (
        <GlowPanel id="cost-error" error onRetry={load} />
      ) : loading && !data ? (
        <GlowPanel id="cost-loading" loading />
      ) : (
        <div style={{ opacity: loading ? 0.6 : 1, transition: "opacity .3s" }}>
          {!spends.length ? (
            <GlowPanel id="cost-empty">
              <EmptyNote icon={Wallet}>Lance o gasto do mês para ver o custo por matrícula.</EmptyNote>
            </GlowPanel>
          ) : (
          <div className="pk-grid">
            <GlowStat id="cost-spent" label="Gasto em anúncios" value={brl(total.adSpend)} hint={`Meses de ${monthText(data.fromMonth)} a ${monthText(data.toMonth)}`} />
            <GlowStat id="cost-enrollments" label="Matrículas" value={nf(total.enrollments)} hint="Confirmadas no período" />
            <GlowStat id="cost-per" label="Custo por matrícula" value={money(total.costPerEnrollment)} hint="Só o gasto em anúncios" />
            <GlowStat id="cost-total" label="Custo total por matrícula" value={money(total.totalCostPerEnrollment)} hint={`Com mensagens da Meta e IA (${brl(total.systemCost)})`} />
          </div>
          )}

          <GlowPanel id="cost-table" style={{ marginTop: 12 }}>
            <div className={classes.head}>
              <Switch label="Agrupar por" value={tab} onChange={setTab} options={TABS} />
            </div>
            {tab === "whatsapp" ? (
              <WhatsAppCost wa={data.whatsapp} classes={classes} />
            ) : rows.length ? (
              <div className={classes.scroll}>
                <table className={classes.table}>
                  <thead>
                    <tr>
                      <th>{FIRST_COL[tab]}</th><th>Leads</th><th>Matrículas</th><th>Conversão</th><th>Gasto em anúncio</th><th>Custo por lead</th>
                      <th>Custo por matrícula</th><th>Custos do sistema</th><th>Custo total por matrícula</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key}>
                        <td className={classes.strong}>{r.name}</td>
                        <td>{nf(r.leads)}</td>
                        <td>{nf(r.enrollments)}</td>
                        <td>{pctText(r.conversion)}</td>
                        <td>{r.adSpend ? brl(r.adSpend) : "—"}</td>
                        <td>{money(r.costPerLead)}</td>
                        <td className={classes.strong}>{money(r.costPerEnrollment)}</td>
                        <td>{r.systemCost ? brl(r.systemCost) : "—"}</td>
                        <td className={classes.strong}>{money(r.totalCostPerEnrollment)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyNote>{tab === "campaign" ? "Nenhuma campanha no período. Use links com utm_campaign ou lance o gasto com o nome da campanha." : "Nada no período."}</EmptyNote>
            )}
          </GlowPanel>

          {spends.length > 0 && <GlowPanel id="cost-spends" title="Gastos lançados" sub="Gasto sem polo é dividido entre os polos pelos leads novos do canal no mês." style={{ marginTop: 12 }}>
            {spends.map((s) => (
              <div key={s.id} className={classes.spendRow}>
                <div className={classes.spendText}>
                  <div className={classes.strong}>{s.source} · {brl(s.amount)}</div>
                  <div className={classes.spendSub}>{monthText(s.month)} · {poloName(s.poloId)}{many ? ` · ${universityName(s.institutionId)}` : ""}{s.campaign ? ` · ${s.campaign}` : ""}</div>
                </div>
                <IconButton size="small" aria-label="Editar o gasto" onClick={() => edit(s)}><Pencil size={16} /></IconButton>
                <IconButton size="small" aria-label="Apagar o gasto" onClick={() => remove(s)}><Trash2 size={16} /></IconButton>
              </div>
            ))}
          </GlowPanel>}
        </div>
      )}

      <Dialog open={!!form} onClose={() => !saving && setForm(null)} classes={{ paper: classes.paper }} aria-labelledby="spend-title">
        <DialogTitle id="spend-title">{form && form.id ? "Editar gasto" : "Lançar gasto"}</DialogTitle>
        {form && (
          <DialogContent dividers>
            <div className={classes.fields}>
              <TextField label="Mês" type="month" variant="outlined" size="small" value={form.month} onChange={field("month")} InputLabelProps={{ shrink: true }} fullWidth />
              <TextField select label="Canal" variant="outlined" size="small" value={form.source} onChange={field("source")} fullWidth>
                {channels.map((c) => <MenuItem key={c.name} value={c.name}>{c.name}</MenuItem>)}
                {form.source && !channels.some((c) => c.name === form.source) && <MenuItem value={form.source}>{form.source}</MenuItem>}
              </TextField>
              <TextField label="Campanha (opcional)" variant="outlined" size="small" value={form.campaign} onChange={field("campaign")} inputProps={{ maxLength: 120 }}
                helperText="O mesmo nome do utm_campaign ou do título do anúncio." fullWidth />
              <TextField select label="Polo" variant="outlined" size="small" value={form.poloId} onChange={field("poloId")} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }} fullWidth>
                <MenuItem value="">Todos os polos (divide pelos leads)</MenuItem>
                {polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
              </TextField>
              {many && (
                <TextField id="spend-university" select label="Universidade" variant="outlined" size="small" value={form.institutionId} onChange={field("institutionId")} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}
                  helperText="Sem universidade, o gasto conta para a universidade do histórico." fullWidth>
                  <MenuItem value="">Sem universidade</MenuItem>
                  {universities.map((u) => <MenuItem key={u.id} value={u.id}>{u.shortName || u.name}</MenuItem>)}
                </TextField>
              )}
              <TextField label="Valor (R$)" variant="outlined" size="small" value={form.amount} onChange={field("amount")} inputProps={{ inputMode: "decimal" }} placeholder="0,00" fullWidth />
              {!form.id && (
                <TextField select label="Repetir" variant="outlined" size="small" value={form.repeat} onChange={field("repeat")} fullWidth>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <MenuItem key={n} value={n}>{n === 1 ? "Só neste mês" : `Por ${n} meses`}</MenuItem>)}
                </TextField>
              )}
            </div>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setForm(null)} disabled={saving}>Cancelar</Button>
          <Button variant="contained" color="primary" disableElevation onClick={save} disabled={saving || !form || !form.month || !form.source || !form.amount}>
            {saving ? "Salvando..." : "Salvar"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default CostPerEnrollment;
