import React, { useCallback, useContext, useEffect, useState } from "react";
import { Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, LinearProgress, MenuItem, Paper, TextField, makeStyles } from "@material-ui/core";
import { useHistory, useLocation } from "react-router-dom";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { format, parseISO } from "date-fns";
import { toast } from "react-toastify";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import ConfirmationModal from "../../components/ConfirmationModal";
import { ErrorState } from "../../components/ui";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";

// Diagnóstico da carteira: what the reading of the conversations copied from each WhatsApp found (the leads already went to the funnel by
// themselves), in six situations, with corrections in batch: change the stage, "Não é lead", back to the funnel.
const SITUATIONS = [
  ["quente", "Quentes", "var(--c-won)"],
  ["retomar", "Para retomar", "var(--c-leads)"],
  ["esquecido", "Esquecidos", "var(--c-lost)"],
  ["perdido", "Perdidos", "var(--c-muted)"],
  ["confirmar", "Matrículas a confirmar", "var(--c-teal)"],
  ["pessoal", "Não é lead", "var(--c-warn)"],
];
const LABEL = Object.fromEntries(SITUATIONS.map(([k, l]) => [k, l]));
const COLOR = Object.fromEntries(SITUATIONS.map(([k, , c]) => [k, c]));
const ACTION_DONE = { etapa: "etapa corrigida", nao_lead: "marcado como Não é lead", voltar_funil: "voltou ao funil" };

const useStyles = makeStyles((theme) => ({
  scroll: { flex: 1, overflowY: "auto", overflowX: "hidden", display: "grid", gap: 12, alignContent: "start", padding: theme.spacing(0.5, 0, 10), ...theme.scrollbarStyles },
  numbers: { display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0,1fr)" } },
  number: { padding: 12, borderRadius: 12, display: "grid", gap: 6, cursor: "pointer", border: "1px solid var(--line, rgba(148,163,184,.35))", textAlign: "left", font: "inherit", color: "inherit", background: "var(--surface)" },
  numberOn: { borderColor: theme.palette.primary.main, boxShadow: `0 0 0 1px ${theme.palette.primary.main}` },
  totals: { display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "repeat(2, minmax(0,1fr))" } },
  total: { padding: "10px 12px", borderRadius: 12, border: "1px solid var(--line, rgba(148,163,184,.35))", background: "var(--surface)", cursor: "pointer", font: "inherit", color: "inherit", textAlign: "left", display: "grid", gap: 2, borderLeftWidth: 4, "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}` } },
  totalOn: { background: "var(--surface-2, rgba(11,66,121,.06))" },
  big: { fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" },
  muted: { fontSize: 12.5, color: "var(--text-2)", overflowWrap: "anywhere" },
  row: { display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", alignItems: "center", gap: 10, padding: "10px 12px", borderBottom: "1px solid var(--line, rgba(148,163,184,.25))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "auto minmax(0,1fr)" } },
  name: { fontWeight: 600, overflowWrap: "anywhere" },
  pill: { display: "inline-flex", alignItems: "center", fontSize: 11.5, fontWeight: 700, padding: "1px 8px", borderRadius: 99, color: theme.palette.common.white, whiteSpace: "nowrap" },
  summary: { fontSize: 13, color: "var(--text-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  open: { [theme.breakpoints.down("xs")]: { gridColumn: "2" } },
  bar: {
    position: "sticky", bottom: 0, zIndex: 3, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 12px", borderRadius: 12,
    background: "var(--surface)", border: "1px solid var(--line-strong, rgba(148,163,184,.5))", boxShadow: "0 8px 24px -12px rgba(15,23,42,.35)",
  },
  control: { height: 36 },
  empty: { padding: 40, textAlign: "center", color: "var(--text-2)" },
}));

// "Reorganizar carteira" (only the administrator): the preview first (nothing changes), then the chosen corrections of that same preview
const when = (v) => (v ? format(parseISO(v), "dd/MM/yy HH:mm") : "vazio");
const Reorganize = ({ open, onClose, onDone }) => {
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPreview(null); setFailed(false); setChosen({});
    api.get("/crm/reorganizar").then(({ data }) => { setPreview(data); setChosen(Object.fromEntries(data.rules.filter((r) => r.count > 0).map((r) => [r.rule, true]))); }).catch(() => setFailed(true));
  }, [open]);
  const rules = Object.keys(chosen).filter((k) => chosen[k]);
  const apply = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/crm/reorganizar", { tokens: Object.fromEntries(preview.rules.filter((r) => rules.includes(r.rule)).map((r) => [r.rule, r.token])), regras: rules });
      const left = data.remaining ? ` Restam ${data.remaining} leads: abra a prévia de novo para aplicar o resto.` : "";
      const skipped = data.skipped && data.skipped.length ? ` ${data.skipped.length} ficaram como estavam, porque mudaram desde a prévia.` : "";
      toast.success(`${data.changes} ${data.changes === 1 ? "correção aplicada" : "correções aplicadas"} em ${data.leads} ${data.leads === 1 ? "lead" : "leads"}. Cada uma ficou na atividade do lead.${skipped}${left}`, { autoClose: 9000 });
      onDone();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  const show = (r, c) => (r === "dono" ? (c.toLabel || `usuário ${c.to}`) : r === "nome" ? c.to : when(c.to));
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="md" aria-labelledby="reorg-title">
      <DialogTitle id="reorg-title">Reorganizar a carteira</DialogTitle>
      <DialogContent dividers>
        {failed ? <ErrorState title="Não foi possível montar a prévia" text="Tente de novo." compact /> : !preview ? <div>Montando a prévia... nada é alterado agora.</div> : (
          <div style={{ display: "grid", gap: 14 }}>
            <div style={{ fontSize: 13.5 }}>Prévia: o que as conversas já mostram e o cadastro ainda não tem. Nada muda até você aplicar, e nada é apagado. Cada correção fica na atividade do lead, com o valor de antes. Cada vez, no máximo 500 leads.</div>
            {preview.queueMode && <div style={{ fontSize: 13.5 }} role="note">A fila comum está ligada: a correção do dono não é feita, porque o dono é quem pega o lead na fila.</div>}
            {preview.rules.map((r) => (
              <div key={r.rule} style={{ display: "grid", gap: 4 }}>
                <FormControlLabel control={<Checkbox color="primary" checked={!!chosen[r.rule]} disabled={!r.count} onChange={() => setChosen((c) => ({ ...c, [r.rule]: !c[r.rule] }))} />}
                  label={<span><b>{r.count}</b> · {r.label}</span>} />
                {r.sample.slice(0, 5).map((c) => (
                  <div key={`${r.rule}-${c.leadId}`} style={{ fontSize: 12.5, color: "var(--text-2, #64748b)", paddingLeft: 32, overflowWrap: "anywhere" }}>
                    {c.name || `Lead ${c.leadId}`}: {r.rule === "nome" ? c.from || "sem nome" : r.rule === "dono" ? (c.from ? "outro dono" : "sem dono") : when(c.from)} → {show(r.rule, c)}
                  </div>
                ))}
              </div>
            ))}
            {preview.duplicates > 0 && <div style={{ fontSize: 13.5 }}><b>{preview.duplicates}</b> grupos de leads parecem a mesma pessoa. Junte pela tela <a href="/crm/duplicados">Duplicados</a>, um grupo por vez.</div>}
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Fechar</Button>
        <Button variant="contained" color="primary" disableElevation disabled={busy || !preview || !rules.length} onClick={apply}>Aplicar as correções escolhidas</Button>
      </DialogActions>
    </Dialog>
  );
};

const Diagnosis = () => {
  const classes = useStyles();
  const history = useHistory();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [whatsappId, setWhatsappId] = useState(new URLSearchParams(location.search).get("numero") || "");
  const [situation, setSituation] = useState(new URLSearchParams(location.search).get("situacao") || "");
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState({});
  const [stages, setStages] = useState([]);
  const [stageId, setStageId] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [reorg, setReorg] = useState(false);
  const { user } = useContext(AuthContext);

  const load = useCallback(() => {
    setFailed(false);
    api.get("/crm/diagnostico", { params: { whatsappId: whatsappId || undefined, situacao: situation || undefined, page } })
      .then(({ data: d }) => { setData(d); setPicked({}); })
      .catch(() => setFailed(true));
  }, [whatsappId, situation, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get("/lead-stages").then(({ data: d }) => setStages((Array.isArray(d) ? d : d.stages || []).filter((s) => s.type === "open"))).catch(() => undefined); }, []);

  const items = (data && data.items) || [];
  const ids = Object.keys(picked).filter((k) => picked[k]).map(Number);
  const allOn = items.length > 0 && items.every((i) => picked[i.id]);
  const run = async (acao) => {
    setConfirm(null);
    setBusy(true);
    try {
      const { data: r } = await api.post("/crm/diagnostico/lote", { readingIds: ids, acao, stageId: acao === "etapa" ? Number(stageId) : undefined });
      const why = { matriculado: "matriculado", fora_do_escopo: "lead de outra pessoa", sem_lead: "sem lead", sem_contato: "sem contato", erro: "erro ao salvar" };
      const reasons = [...new Set((r.skipped || []).map((x) => why[x.reason] || x.reason))].join(", ");
      const left = r.skipped && r.skipped.length ? ` ${r.skipped.length} ${r.skipped.length === 1 ? "ficou" : "ficaram"} como estava${r.skipped.length === 1 ? "" : "m"} (${reasons}).` : "";
      toast.success(`${r.changed} ${r.changed === 1 ? "conversa" : "conversas"}: ${ACTION_DONE[acao]}.${left}`);
      load();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  const chooseSituation = (key) => { setSituation((cur) => (cur === key ? "" : key)); setPage(1); };
  const chooseNumber = (id) => { setWhatsappId((cur) => (String(cur) === String(id) ? "" : String(id))); setPage(1); };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1;

  return (
    <MainContainer>
      <MainHeader>
        <button type="button" onClick={() => (history.length > 1 ? history.goBack() : history.push("/crm/painel"))} aria-label="Voltar" style={{ display: "inline-flex", alignItems: "center", gap: 6, border: 0, background: "transparent", color: "inherit", cursor: "pointer", fontFamily: "inherit", fontSize: 14, padding: "6px 8px 6px 0" }}><ArrowLeft size={18} />Voltar</button>
        <Title>Diagnóstico da carteira</Title>
        {isStrictAdmin(user) && <Button variant="outlined" style={{ marginLeft: "auto", height: 36 }} onClick={() => setReorg(true)}>Reorganizar carteira</Button>}
      </MainHeader>
      <Reorganize open={reorg} onClose={() => setReorg(false)} onDone={() => { setReorg(false); load(); }} />
      {failed && !data ? <ErrorState title="Não foi possível carregar o diagnóstico" text="Confira a conexão e tente de novo." onRetry={load} /> : !data ? (
        <div className={classes.empty}>Carregando o diagnóstico...</div>
      ) : data.numbers.length === 0 ? (
        <Paper variant="outlined" className={classes.empty}>Nenhuma conversa copiada lida ainda. Quando um WhatsApp por QR Code é conectado com o histórico, a leitura aparece aqui.</Paper>
      ) : (
        <div className={classes.scroll}>
          <div className={classes.muted}>O que a leitura das conversas copiadas encontrou. Os leads já estão no funil; aqui você confere e corrige vários de uma vez.</div>
          <div className={classes.numbers} role="list" aria-label="Números">
            {data.numbers.map((n) => (
              <button type="button" key={n.id} role="listitem" className={`${classes.number} ${String(whatsappId) === String(n.id) ? classes.numberOn : ""}`} onClick={() => chooseNumber(n.id)} aria-pressed={String(whatsappId) === String(n.id)}>
                <span className={classes.name}>{n.name}</span>
                <span className={classes.muted}>{n.ownerName ? `${n.ownerName} · ` : ""}{n.copiedAt ? `copiado em ${format(parseISO(n.copiedAt), "dd/MM")}` : "cópia sem data"}</span>
                <LinearProgress variant="determinate" value={n.total ? (n.done / n.total) * 100 : 0} aria-label={`Leitura de ${n.name}`} />
                <span className={classes.muted}>{n.done} de {n.total} lidas{n.pending ? ` · ${n.pending} na fila` : ""}{n.failed ? ` · ${n.failed} com erro` : ""}</span>
              </button>
            ))}
          </div>
          <div className={classes.totals} role="group" aria-label="Situações">
            {SITUATIONS.map(([key, label, color]) => (
              <button type="button" key={key} className={`${classes.total} ${situation === key ? classes.totalOn : ""}`} style={{ borderLeftColor: color }} onClick={() => chooseSituation(key)} aria-pressed={situation === key}>
                <span className={classes.big}>{data.totals[key] || 0}</span>
                <span className={classes.muted}>{label}</span>
              </button>
            ))}
          </div>
          <Paper variant="outlined">
            <div className={classes.row} style={{ fontWeight: 600 }}>
              <Checkbox color="primary" checked={allOn} indeterminate={!allOn && ids.length > 0} onChange={() => setPicked(allOn ? {} : Object.fromEntries(items.map((i) => [i.id, true])))} inputProps={{ "aria-label": "Escolher todas desta página" }} />
              <span>{data.total} {data.total === 1 ? "conversa" : "conversas"}{situation ? ` · ${LABEL[situation]}` : ""}</span>
            </div>
            {items.length === 0 ? <div className={classes.empty}>Nada nesta situação.</div> : items.map((i) => (
              <div key={i.id} className={classes.row}>
                <Checkbox color="primary" checked={!!picked[i.id]} onChange={() => setPicked((p) => ({ ...p, [i.id]: !p[i.id] }))} inputProps={{ "aria-label": `Escolher ${(i.lead && i.lead.name) || i.contato || "conversa"}` }} />
                <div style={{ minWidth: 0, display: "grid", gap: 3 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span className={classes.name}>{(i.lead && i.lead.name) || i.contato || "Sem nome"}</span>
                    <span className={classes.pill} style={{ background: COLOR[i.situacao] }}>{LABEL[i.situacao]}</span>
                    {i.etapa && <span className={classes.muted}>{i.lead && i.lead.historico ? "fora do funil" : i.etapa.name}</span>}
                    {i.corrigido && <span className={classes.muted}>· {ACTION_DONE[i.corrigido.acao] || "corrigido"}</span>}
                  </div>
                  {i.resumo && <div className={classes.summary} title={i.resumo}>{i.resumo}</div>}
                  {i.proximo && <div className={classes.muted}>Próximo passo: {i.proximo}</div>}
                </div>
                <Button size="small" className={classes.open} startIcon={<MessageCircle size={14} />} onClick={() => history.push(`/tickets/${i.ticketId}`)}>Abrir conversa</Button>
              </div>
            ))}
            {pages > 1 && (
              <div className={classes.row} style={{ gridTemplateColumns: "1fr auto auto", borderBottom: 0 }}>
                <span className={classes.muted}>Página {page} de {pages}</span>
                <Button size="small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
                <Button size="small" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Próxima</Button>
              </div>
            )}
          </Paper>
          {ids.length > 0 && (
            <div className={classes.bar} role="region" aria-label="Correções em lote">
              <b>{ids.length} {ids.length === 1 ? "escolhida" : "escolhidas"}</b>
              <TextField select size="small" variant="outlined" label="Mudar para a etapa" value={stageId} onChange={(e) => setStageId(e.target.value)} style={{ minWidth: 200 }} InputProps={{ className: classes.control }}>
                {stages.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
              </TextField>
              <Button variant="contained" color="primary" disableElevation className={classes.control} disabled={busy || !stageId} onClick={() => run("etapa")}>Mudar etapa</Button>
              <Button variant="outlined" className={classes.control} disabled={busy} onClick={() => setConfirm("nao_lead")}>Não é lead</Button>
              <Button variant="outlined" className={classes.control} disabled={busy} onClick={() => setConfirm("voltar_funil")}>Voltar ao funil</Button>
            </div>
          )}
        </div>
      )}
      <ConfirmationModal
        title={confirm === "nao_lead" ? "Marcar como Não é lead?" : "Voltar ao funil?"}
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={() => run(confirm)}
      >
        {confirm === "nao_lead"
          ? `${ids.length} ${ids.length === 1 ? "contato fica" : "contatos ficam"} como amigo ou família e ${ids.length === 1 ? "sai" : "saem"} do funil e das estatísticas. Quem tem matrícula ou lead de outra pessoa fica como está. Dá para desfazer com "Voltar ao funil".`
          : `${ids.length} ${ids.length === 1 ? "lead volta" : "leads voltam"} para o funil, na primeira etapa aberta se estiverem fora dele.`}
      </ConfirmationModal>
    </MainContainer>
  );
};

export default Diagnosis;
