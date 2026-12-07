import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useHistory, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Tab, Tabs, TextField, makeStyles,
} from "@material-ui/core";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import { EmptyState, ErrorState } from "../../components/ui";
import { confirmDialog, promptDialog } from "../../components/ConfirmDialog";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { readRelation, relationSummary, sendRelation, toCsv } from "./relation";
import MonthPolos from "./MonthPolos";
import WithoutPdf from "./WithoutPdf";
import PoloCards from "./PoloCards";
import { BatchPanel, CHANNEL_LABEL, MyBillets, Senders } from "./Qr";
import RelacaoSiaaImport from "./RelacaoSiaaImport";
import CollectWindows from "./CollectWindows";
import { Skeleton } from "../../components/ui";
import BrandLoader from "../../components/BrandLoader";
import { appTz } from "../../utils/appTime";
import { brDate, brl, when } from "./format";
import { STATE_INFO, buildRows, cycleTotals, markPaid, paymentReady as hasPaymentData, pct, poloPayment, sumPolos, undoPaid } from "./billetStatus";
import PaymentStrip from "./PaymentStrip";
import PayDialog from "./PayDialog";
import StudentsPanel from "./StudentsPanel";
import { BoardTop, PolosBoard, PoloReason, PoloSummary, StudentList } from "./BoardV2";
import { BoardActions, BoardSubHeader, SEND_TABS, SETTINGS_TABS, sendSteps } from "./BoardNav";
import { countsOf, shownRows } from "./boardModel";
import useUiV2 from "../../hooks/useUiV2";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import { AreaHint } from "./AreaHint";

// Boletos (ESP-021, Partes 1 e 2): os boletos de mensalidade que a instituição emite no SIAA, importados por polo e mês. O administrador
// importa a situação dos alunos e os PDFs, confere, monta o lote e o envia para a aprovação; o aprovador aprova ou recusa. A coordenação
// só lê o próprio polo. 2C: o lote aprovado sai pelo número QR do tutor de cada aluno, numa fila espaçada; o tutor vê só os próprios alunos.
// O envio pelo número oficial e o e-mail (Parte 3) ainda não existem: um lote do canal oficial aprovado fica esperando.
const useStyles = makeStyles((theme) => ({
  body: { padding: theme.spacing(2), display: "grid", gap: theme.spacing(2), minWidth: 0, overflowY: "auto", flex: 1 },
  card: { borderRadius: 16, padding: theme.spacing(2), display: "grid", gap: theme.spacing(1.25), minWidth: 0 },
  row: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  h: { fontWeight: 700, fontSize: 15 },
  stats: { display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))" },
  stat: { borderRadius: 12, padding: "8px 12px", border: "1px solid rgba(127,140,160,.3)" },
  statN: { fontWeight: 700, fontSize: 20, fontVariantNumeric: "tabular-nums" },
  tableWrap: { overflowX: "auto", minWidth: 0 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5 },
  cell: { padding: "6px 8px", borderTop: "1px solid rgba(127,140,160,.25)", textAlign: "left", verticalAlign: "top" },
  num: { padding: "6px 8px", borderTop: "1px solid rgba(127,140,160,.25)", textAlign: "right", fontVariantNumeric: "tabular-nums", verticalAlign: "top", whiteSpace: "nowrap" },
  field: { minWidth: 160 },
}));

const thisMonth = () => new Date().toLocaleDateString("sv-SE", { timeZone: appTz() }).slice(0, 7);
const CHECK = { ok: "Conferido", conferir: "Conferir", bloqueado: "Bloqueado", sem_boleto: "Sem boleto" };
const NO_BILLET = { nao_existem_boletos: "Não existem boletos no SIAA", acordo_sem_2a_via: "Acordo sem 2ª via", outro: "Outro" };
const STATUS = { rascunho: "Rascunho", aguardando: "Aguardando aprovação", aprovado: "Aprovado", recusado: "Recusado", enviando: "Enviando", concluido: "Concluído", cancelado: "Cancelado", pausado: "Pausado" };
const KIND = { mensal: "Mensalidade", cobranca: "Em aberto", lembrete: "Lembrete" };
const EVENT = { criado: "Criado", enviado_para_aprovacao: "Enviado para aprovação", aprovado: "Aprovado", recusado: "Recusado", voltou_para_rascunho: "Voltou para rascunho", cancelado: "Cancelado", boleto_retirado: "Aluno retirado", envio_iniciado: "Envio iniciado", envio_concluido: "Envio concluído" };
const CHUNK = 40;


const openPdf = async (id) => {
  // the window opens before the wait (a blocked popup otherwise); the PDF comes with the login, never by a public link
  const w = window.open("", "_blank");
  try {
    const { data } = await api.get(`/billets/items/${id}/pdf`, { responseType: "blob" });
    const url = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
    if (w) w.location.href = url; else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { if (w) w.close(); toastError(e); }
};

const Stat = ({ label, value, classes }) => (
  <div className={classes.stat}><div className={classes.statN}>{value}</div><div className={classes.hint}>{label}</div></div>
);

// confirm or correct the three fields of a PDF by hand
const FieldsDialog = ({ open, title, initial, withRgm, onClose, onSave }) => {
  const [v, setV] = useState(initial);
  useEffect(() => { if (open) setV(initial); }, [open, initial]);
  const cents = Math.round(Number(String(v.amount || "").replace(/\./g, "").replace(",", ".")) * 100);
  const ok = cents > 0 && /^\d{4}-\d{2}-\d{2}$/.test(v.dueDate || "") && (!withRgm || String(v.rgm || "").trim());
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent style={{ display: "grid", gap: 12 }}>
        {withRgm && <TextField variant="outlined" size="small" label="RGM" value={v.rgm || ""} onChange={(e) => { const x = e.target.value; setV((c) => ({ ...c, rgm: x })); }} />}
        <TextField variant="outlined" size="small" label="Valor (R$)" placeholder="199,00" value={v.amount || ""} onChange={(e) => { const x = e.target.value; setV((c) => ({ ...c, amount: x })); }} />
        <TextField variant="outlined" size="small" type="date" label="Vencimento" InputLabelProps={{ shrink: true }} value={v.dueDate || ""} onChange={(e) => { const x = e.target.value; setV((c) => ({ ...c, dueDate: x })); }} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button color="primary" variant="contained" disabled={!ok} onClick={() => onSave({ rgm: withRgm ? String(v.rgm).trim() : undefined, amountCents: cents, dueDate: v.dueDate })}>Salvar</Button>
      </DialogActions>
    </Dialog>
  );
};

// a secretaria vê só a situação: nem valor nem vencimento em tela ou arquivo (o servidor continua sendo quem decide o que ela recebe)
const isDesk = (me) => !!(me && me.billetDesk && !me.admin && !me.coordination);

const BatchDialog = ({ id, me, onClose, onChanged }) => {
  const classes = useStyles();
  const desk = isDesk(me);
  const [b, setB] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get(`/billets/batches/${id}`).then(({ data }) => setB(data)).catch((e) => { toastError(e); setFailed(true); });
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn, ok) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); load(); onChanged(); } catch (e) { toastError(e); load(); } finally { setBusy(false); }
  };
  const s = (b && b.summary) || {};
  const askText = `${s.students || 0} aluno(s)${desk ? "" : `, total de ${brl(s.totalCents)}`}.`;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" scroll="paper">
      <DialogTitle>{b ? `Lote ${b.id}: ${KIND[b.kind] || b.kind} de ${b.monthName || b.month} · ${b.polo || ""}` : "Lote"}</DialogTitle>
      <DialogContent dividers style={{ display: "grid", gap: 14 }}>
        {failed ? <ErrorState title="Não foi possível abrir o lote." onRetry={load} compact /> : !b ? <BrandLoader size={28} /> : (
          <>
            <div className={classes.row}>
              <Chip size="small" label={STATUS[b.status] || b.status} color={b.status === "aprovado" ? "primary" : "default"} />
              {s.channel && <span className={classes.hint}>Canal: {CHANNEL_LABEL[s.channel] || s.channel}</span>}
              {b.scheduledFor && <span className={classes.hint}>Envio previsto: {when(b.scheduledFor)}{s.channel === "oficial" ? " (o envio pelo número oficial ainda não existe nesta versão)" : ""}</span>}
            </div>
            <div className={classes.stats}>
              <Stat classes={classes} label="Alunos no envio" value={s.students || 0} />
              {!desk && <Stat classes={classes} label="Total" value={brl(s.totalCents)} />}
              {s.channel === "qr_tutor" ? (
                <>
                  <Stat classes={classes} label="Pelo número do tutor" value={s.qr || 0} />
                  <Stat classes={classes} label="Sem canal no WhatsApp" value={s.semCanal || 0} />
                </>
              ) : (
                <>
                  <Stat classes={classes} label="WhatsApp" value={s.whatsapp || 0} />
                  <Stat classes={classes} label="Confirmar o número antes" value={s.confirmacao || 0} />
                </>
              )}
              <Stat classes={classes} label="E-mail" value={s.email || 0} />
              <Stat classes={classes} label="Ficam de fora" value={s.leftOut || 0} />
            </div>
            <div className={classes.hint}>
              Modelo: {b.templateName || "nenhum modelo dos boletos salvo"}{s.officialNumber === false ? " · o polo não tem número oficial (WhatsApp da Meta)" : ""}{s.mailConfigured === false ? " · o e-mail do sistema não está configurado" : ""}
            </div>
            {b.decisionNote && <div className={classes.hint}>Motivo da recusa: {b.decisionNote}</div>}
            {me.admin && b.status === "rascunho" && b.items.length > 0 && !s.students && (
              <div className={classes.hint} data-testid="batch-no-channel">Nenhum aluno deste lote tem canal de envio (WhatsApp ou e-mail): o lote não pode ir para aprovação. Confira o opt-in, o número do tutor e o e-mail dos alunos.</div>
            )}
            {s.channel === "qr_tutor" && <BatchPanel id={b.id} dueHint={!desk && b.items.length ? brDate([...b.items].map((x) => x.dueDate).sort()[0]) : ""} />}
            {/* a amostra é a mensagem do aluno, com valor e vencimento */}
            {!desk && b.sample && b.sample.length > 0 && (
              <div style={{ display: "grid", gap: 6 }}>
                <div className={classes.h}>Como a mensagem fica (amostra)</div>
                {b.sample.map((x, i) => <Paper key={i} variant="outlined" style={{ padding: 10, fontSize: 13.5, whiteSpace: "pre-wrap" }}>{x.text || "(modelo sem texto)"}<div className={classes.hint}>{x.channels.join(" e ")}</div></Paper>)}
              </div>
            )}
            <div className={classes.tableWrap}>
              <table className={classes.table}>
                <thead><tr><th className={classes.cell}>Aluno</th>{!desk && <th className={classes.num}>Valor</th>}{!desk && <th className={classes.cell}>Vencimento</th>}<th className={classes.cell}>Por onde</th>{me.admin && b.status === "rascunho" && <th className={classes.cell} />}</tr></thead>
                <tbody>
                  {b.items.map((it) => (
                    <tr key={it.billetId}>
                      <td className={classes.cell}>{it.name || "-"}</td>
                      {!desk && <td className={classes.num}>{brl(it.amountCents)}</td>}
                      {!desk && <td className={classes.cell}>{brDate(it.dueDate)}</td>}
                      <td className={classes.cell}>{[it.whatsapp === "qr" ? "WhatsApp do tutor" : it.whatsapp === "whatsapp" ? "WhatsApp" : it.whatsapp === "confirmacao" ? "WhatsApp (confirmar o número)" : null, it.email ? "E-mail" : null].filter(Boolean).join(" e ") || <span className={classes.hint}>De fora: {it.reason || "sem canal"}</span>}</td>
                      {me.admin && b.status === "rascunho" && (
                        <td className={classes.cell}><Button size="small" disabled={busy} onClick={() => act(() => api.delete(`/billets/batches/${b.id}/items/${it.billetId}`), "Aluno retirado do lote.")}>Retirar</Button></td>
                      )}
                    </tr>
                  ))}
                  {b.items.length === 0 && <tr><td className={classes.cell} colSpan={desk ? 3 : 5}>Nenhum boleto no lote.</td></tr>}
                </tbody>
              </table>
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              <div className={classes.h}>Histórico</div>
              {b.history.map((h, i) => <div key={i} className={classes.hint}>{when(h.at)} · {EVENT[h.action] || h.action}{h.by ? ` · ${h.by}` : ""}{h.note ? ` · ${h.note}` : ""}</div>)}
            </div>
          </>
        )}
      </DialogContent>
      <DialogActions style={{ flexWrap: "wrap", gap: 6 }}>
        {b && me.admin && b.status === "rascunho" && (
          <Button color="primary" variant="contained" disabled={busy || !b.items.length || !s.students} onClick={async () => {
            if (await confirmDialog({ title: "Enviar o lote para aprovação?", message: `${askText} Os aprovadores recebem um aviso.`, confirmText: "Enviar para aprovação" })) act(() => api.post(`/billets/batches/${b.id}/submit`), "Lote enviado para aprovação.");
          }}>Enviar para aprovação</Button>
        )}
        {b && me.approver && b.status === "aguardando" && (
          <>
            <Button color="primary" variant="contained" disabled={busy} onClick={async () => {
              if (await confirmDialog({ title: "Aprovar o lote?", message: askText, confirmText: "Aprovar" })) act(() => api.post(`/billets/batches/${b.id}/decision`, { approve: true }), "Lote aprovado.");
            }}>Aprovar</Button>
            <Button disabled={busy} onClick={async () => {
              const note = await promptDialog({ title: "Recusar o lote?", label: "Motivo (sem dados de alunos)", required: true, multiline: true, confirmText: "Recusar" });
              if (note !== null) act(() => api.post(`/billets/batches/${b.id}/decision`, { approve: false, note }), "Lote recusado.");
            }}>Recusar</Button>
          </>
        )}
        {b && me.admin && ["rascunho", "aguardando", "aprovado", "recusado"].includes(b.status) && (
          <Button disabled={busy} onClick={async () => {
            const note = await promptDialog({ title: "Cancelar o lote?", label: "Motivo (opcional)", confirmText: "Cancelar o lote", cancelText: "Voltar" });
            if (note !== null) act(() => api.post(`/billets/batches/${b.id}/cancel`, { note }), "Lote cancelado.");
          }}>Cancelar lote</Button>
        )}
        <Button onClick={onClose}>Fechar</Button>
      </DialogActions>
    </Dialog>
  );
};

const Billets = () => {
  const classes = useStyles();
  const history = useHistory();
  const { search } = useLocation();
  // the clean screen (ESP-025, T17), off by default: off, nothing below changes
  const uiV2 = useUiV2("boletos");
  const { user } = useContext(AuthContext);
  const [q, setQ] = useState("");
  const [stateFilter, setStateFilter] = useState("todos");
  const [onlyPending, setOnlyPending] = useState(false);
  const [ov, setOv] = useState(null);
  const [ovFailed, setOvFailed] = useState(false);
  const [month, setMonth] = useState(thisMonth());
  const [poloId, setPoloId] = useState("");
  const [tab, setTab] = useState(() => (Number(new URLSearchParams(search).get("janela")) ? "janelas" : "relacao"));
  const [summary, setSummary] = useState(null);
  const [sumFailed, setSumFailed] = useState(false);
  const [batchFilter, setBatchFilter] = useState("mes");
  const [view, setView] = useState(null);
  const [viewFailed, setViewFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [fields, setFields] = useState(null);
  const [noBillet, setNoBillet] = useState(null);
  // dar baixa (ou desfazer) num boleto: { row, mode: "pay" | "undo" }
  const [payFor, setPayFor] = useState(null);
  // changes when the marks of the polos of the month are saved: the import of the relations reads them again
  const [marks, setMarks] = useState(0);
  const [batchId, setBatchId] = useState(() => Number(new URLSearchParams(search).get("lote")) || null);
  const relationRef = useRef(null);
  const studentPdfRef = useRef(null);
  const studentTarget = useRef(null);
  const pdfRef = useRef(null);
  const chargePdfRef = useRef(null);
  const chargeTarget = useRef(null);

  const loadOverview = useCallback(() => {
    setOvFailed(false);
    api.get("/billets").then(({ data }) => {
      setOv(data);
      // the clean screen opens on "Todos" when there is more than one polo (the table takes the place of the cards)
      setPoloId((cur) => cur || (uiV2 && data.polos.length > 1 ? "all" : data.polos[0] ? String(data.polos[0].id) : ""));
    }).catch((e) => {
      const st = e.response && e.response.status;
      // off (404) or not for this person (403): a notice on the page, not an error
      if (st === 404) setOvFailed("off");
      else if (st === 403) setOvFailed("denied");
      else { toastError(e); setOvFailed(true); }
    });
  }, [uiV2]);
  useEffect(() => { loadOverview(); }, [loadOverview]);

  const loadCycle = useCallback(() => {
    if (!poloId || poloId === "all" || !/^\d{4}-\d{2}$/.test(month)) return;
    setViewFailed(false);
    api.get(`/billets/cycles/${month}/${poloId}`).then(({ data }) => setView(data)).catch((e) => { toastError(e); setViewFailed(true); });
  }, [month, poloId]);
  useEffect(() => { setView(null); loadCycle(); }, [loadCycle]);

  const loadSummary = useCallback(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    setSumFailed(false);
    api.get(`/billets/months/${month}/summary`).then(({ data }) => setSummary(data)).catch(() => setSumFailed(true));
  }, [month]);
  useEffect(() => { setSummary(null); loadSummary(); }, [loadSummary]);

  const rows = useMemo(() => buildRows(view), [view]);
  // the server brought the payment situation (PRs 1a/1b of the backend)? Without it the screen shows no situation, filter or baixa
  const paymentReady = view && view.cycle ? hasPaymentData(rows, view) : true;
  const refresh = () => { loadCycle(); loadOverview(); loadSummary(); };
  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); refresh(); } catch (e) { toastError(e); } finally { setBusy(false); setProgress(""); }
  };
  const base = `/billets/cycles/${month}/${poloId}`;

  // the relation of the SIAA, read in the browser by the reader module (only JSON goes); a copy asks before replacing
  const onRelation = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || !readRelation) return;
    const polo = (ov.polos || []).find((p) => String(p.id) === String(poloId));
    let payload;
    try { payload = await readRelation(file, { siaaCode: polo && polo.siaaCode, term: view && view.cycle ? view.cycle.term : undefined }); } catch (err) { toast.error(err.message || "Não foi possível ler a planilha."); return; }
    if (!payload) return;
    run(async () => {
      let data;
      try { data = await sendRelation(month, poloId, payload); } catch (err) {
        const code = err.response && err.response.data && err.response.data.error;
        if (code !== "ERR_BILLET_IMPORT_REPEATED") throw err;
        if (!(await confirmDialog({ title: "Esta relação já foi importada neste mês.", message: "Substituir a importação anterior? Fica registrado quem substituiu.", confirmText: "Substituir" }))) return;
        data = await sendRelation(month, poloId, payload, true);
      }
      toast.info(relationSummary(data), { autoClose: 12000 });
    });
  };
  const onStudentPdf = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || !studentTarget.current) return;
    const form = new FormData();
    form.append("files", file, file.name);
    run(async () => {
      const { data } = await api.post(`${base}/students/${studentTarget.current}/pdf`, form);
      toast.info(`PDF anexado: ${CHECK[data.check] || data.check}${data.reason ? ` (${data.reason})` : ""}.`);
    });
  };
  // `only`: the ids on the screen (the clean list exports what it shows); without it, every student, as always
  const exportCsv = (only) => {
    const wanted = Array.isArray(only) ? only : null;
    // o arquivo da secretaria não leva valor nem vencimento
    const money = (cells) => (isDesk(ov.me) ? [] : cells);
    // the column "Pagamento" exists only when the server brought the situation (header and cells together)
    const lines = [["Aluno", "RGM", "Situação SIAA", "Ativo", "WhatsApp", "E-mail", "Opt-in", "Boleto", ...money(["Valor", "Vencimento"]), ...(paymentReady ? ["Pagamento"] : [])]];
    // com a lista da tela: as mesmas linhas, na mesma ordem
    (wanted ? wanted.map((id) => view.students.find((st) => st.id === id)).filter(Boolean) : view.students).forEach((st) => {
      const bl = view.billets.find((x) => x.studentId === st.id && x.kind === "mensal");
      const pay = rows.find((r) => r.id === st.id);
      lines.push([st.name, st.rgm, st.siaaStatus || "", st.active === null ? "" : st.active ? "sim" : "não", st.hasWhatsapp ? "sim" : "não", st.hasEmail ? "sim" : "não", st.optIn ? "sim" : "não",
        bl ? CHECK[bl.check] || bl.check : "sem boleto", ...money([bl && bl.amountCents ? (bl.amountCents / 100).toFixed(2).replace(".", ",") : "", bl ? brDate(bl.dueDate) : ""]), ...(paymentReady ? [pay ? STATE_INFO[pay.state].label : ""] : [])]);
    });
    const url = URL.createObjectURL(new Blob([toCsv(lines)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `boletos-${month}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const onPdfs = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    run(async () => {
      const total = { accepted: 0, refused: [], byStatus: { ok: 0, conferir: 0, bloqueado: 0 } };
      for (let i = 0; i < files.length; i += CHUNK) {
        setProgress(`Enviando ${Math.min(i + CHUNK, files.length)} de ${files.length}...`);
        const form = new FormData();
        files.slice(i, i + CHUNK).forEach((f) => form.append("files", f, f.name));
        // eslint-disable-next-line no-await-in-loop
        const { data } = await api.post(`${base}/pdfs`, form);
        total.accepted += data.accepted;
        total.refused.push(...data.refused);
        Object.keys(total.byStatus).forEach((k) => { total.byStatus[k] += data.byStatus[k] || 0; });
      }
      toast.success(`${total.accepted} PDF(s) importado(s): ${total.byStatus.ok} conferido(s), ${total.byStatus.conferir} para conferir, ${total.byStatus.bloqueado} bloqueado(s).`);
      if (total.refused.length) toast.warn(`${total.refused.length} arquivo(s) recusado(s): ${total.refused.slice(0, 3).map((r) => `${r.file} (${r.reason})`).join("; ")}${total.refused.length > 3 ? "..." : ""}`, { autoClose: 12000 });
    });
  };
  const onChargePdf = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || !chargeTarget.current) return;
    const form = new FormData();
    form.append("files", file, file.name);
    run(() => api.post(`/billets/items/${chargeTarget.current}/pdf`, form), "PDF anexado.");
  };
  const adjust = async (st) => {
    const choice = await promptDialog({ title: `Ajustar ${st.name}`, label: "Motivo (mínimo 5 letras)", required: true, confirmText: st.active ? "Não conta como ativo" : "Conta como ativo" });
    if (choice === null) return;
    run(() => api.put(`/billets/students/${st.id}/active`, { active: !st.active, note: choice }), "Ajuste salvo.");
  };
  const optIn = async (st) => {
    if (st.optIn) {
      if (await confirmDialog({ title: `Retirar o opt-in de ${st.name}?`, message: "O aluno deixa de receber os boletos por WhatsApp. A data fica registrada.", confirmText: "Retirar" })) run(() => api.put(`/billets/students/${st.id}/opt-in`, { revoke: true }), "Opt-in retirado.");
      return;
    }
    const note = await promptDialog({ title: `Registrar o opt-in de ${st.name}`, label: "Como o aluno aceitou (ex.: pediu por escrito no atendimento)", required: true, multiline: true, confirmText: "Registrar" });
    if (note !== null) run(() => api.put(`/billets/students/${st.id}/opt-in`, { source: "admin", note }), "Opt-in registrado.");
  };
  const createBatch = async (kind) => {
    setBusy(true);
    try { const { data } = await api.post(`${base}/batches`, { kind }); setBatchId(data.id); refresh(); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const confirmPay = (note, paidAt) => {
    const f = payFor;
    setPayFor(null);
    if (!f || !f.row.billet) return;
    run(() => (f.mode === "undo" ? undoPaid(f.row.billet.id, note) : markPaid(f.row.billet.id, note, paidAt)), f.mode === "undo" ? "Baixa desfeita." : "Baixa registrada.");
  };
  const closeBatch = () => { setBatchId(null); if (new URLSearchParams(search).get("lote")) history.replace("/boletos"); };

  if (ovFailed === "off") return <MainContainer><MainHeader><Title>Boletos</Title></MainHeader><div className={classes.body}><EmptyState title="A área de boletos está desligada." text="O administrador liga em Configurações > Boletos dos alunos." /></div></MainContainer>;
  // the tutor (and anyone else outside the area) sees only the state of the sends of their own students
  if (ovFailed === "denied") return <MainContainer><MainHeader><Title>Boletos dos meus alunos</Title></MainHeader><div className={classes.body}><MyBillets /></div></MainContainer>;
  if (ovFailed) return <MainContainer><MainHeader><Title>Boletos</Title></MainHeader><div className={classes.body}><ErrorState title="Não foi possível abrir os boletos." onRetry={loadOverview} /></div></MainContainer>;
  if (!ov) return <MainContainer><MainHeader><Title>Boletos</Title></MainHeader><div className={classes.body}><BrandLoader size={28} /></div></MainContainer>;

  const me = ov.me || {};
  const c = (view && view.counts) || {};
  const billetOf = (sid) => (view && view.billets.find((x) => x.studentId === sid && x.kind === "mensal")) || null;
  const chargeOf = (sid) => (view && view.billets.find((x) => x.studentId === sid && x.kind === "cobranca")) || null;
  const loose = view && view.billets ? view.billets.filter((x) => x.kind === "mensal" && (x.check !== "ok" || !x.studentId)) : [];
  const nameOf = (sid) => (view && view.students.find((x) => x.id === sid) || {}).name || "-";
  const studentActions = {
    // the actions on the payment work only while the key is on (the server answers 409 otherwise): the screen does not offer them then
    paymentOn: !(view && view.paymentActionsEnabled === false),
    openPdf,
    pay: (r) => setPayFor({ row: r, mode: "pay" }),
    undo: (r) => setPayFor({ row: r, mode: "undo" }),
    adjust,
    optIn,
    attachPdf: (st) => { studentTarget.current = st.id; if (studentPdfRef.current) studentPdfRef.current.click(); },
    noBillet: (st) => setNoBillet({ id: st.id, name: st.name, reason: "", note: "" }),
    charge: (st) => setFields({ charge: st.id, initial: { amount: "", dueDate: "" } }),
    chargePdf: (ch) => { chargeTarget.current = ch.id; if (chargePdfRef.current) chargePdfRef.current.click(); },
  };
  const poloName = ((ov.polos.find((p) => String(p.id) === String(poloId)) || {}).name) || "Polo";
  const selectedSummary = summary && summary.polos.find((p) => String(p.id) === String(poloId));
  const stripTotals = view && view.cycle ? cycleTotals(view, rows) : (selectedSummary && poloPayment(selectedSummary)) || null;
  const everyone = summary && summary.polos.length > 1 ? sumPolos(summary.polos) : null;
  const allPolosLine = everyone && everyone.known > 0
    ? `Todos os polos: ${everyone.totals.paid} de ${everyone.totals.total} pagos (${pct(everyone.totals.paid, everyone.totals.total)}%)${everyone.partial ? ". Alguns polos ainda não têm dados de pagamento." : "."}`
    : "";
  // a secretaria (billetDesk) vê só a situação: sem PDF, sem valor e sem vencimento
  const deskOnly = isDesk(me);
  // nada importado: na tela nova com a ação (Importar para o administrador; os demais pedem à administração)
  const nothingImported = uiV2 ? (
    <EmptyState title="Nada importado para este mês." text={me.admin ? "Comece pela situação do SIAA e depois os PDFs." : "Peça à administração para importar os boletos deste polo."}
      action={me.admin ? <Button variant="contained" color="primary" onClick={() => setTab("importar")}>Importar</Button> : null} />
  ) : <EmptyState title="Nada importado para este mês." text={me.admin ? "Comece pela situação do SIAA e depois os PDFs." : "O administrador ainda não importou os boletos deste polo."} />;
  const otherBatches = (ov.batches || []).filter((x) => !(x.month === month && String(x.poloId) === String(poloId)));
  // Boletos limpos: os passos do envio (com o que falta) e os motivos de pendência por aluno que está na lista
  const steps = sendSteps({ admin: !!me.admin, desk: deskOnly, cycle: !!(view && view.cycle), counts: c, loose: loose.length, batches: (view && view.batches) || [] });
  const reasons = {};
  ((view && view.pending) || []).forEach((p) => { if (rows.some((r) => r.id === p.studentId)) reasons[p.studentId] = reasons[p.studentId] ? `${reasons[p.studentId]}; ${p.reason}` : p.reason; });

  return (
    <MainContainer>
      <MainHeader>
        <Title>Boletos</Title>
        {!uiV2 && <div className={classes.row}>
          <TextField variant="outlined" size="small" type="month" label="Mês" InputLabelProps={{ shrink: true }} value={month} onChange={(e) => setMonth(e.target.value)} className={classes.field} />
          {ov.polos.length > 0 && (
            <TextField select variant="outlined" size="small" label="Polo" value={poloId} onChange={(e) => { const v = e.target.value; setPoloId(v); }} className={classes.field} style={{ minWidth: 200 }} data-testid="polo-select">
              {ov.polos.map((p) => <MenuItem key={p.id} value={String(p.id)}>{p.name}</MenuItem>)}
            </TextField>
          )}
        </div>}
      </MainHeader>
      <div className={classes.body} style={uiV2 ? { alignContent: "start" } : undefined}>
        {uiV2 && ov.polos.length > 0 && (
          <BoardTop month={month} onMonth={setMonth} polos={ov.polos} poloId={poloId} onPolo={(v) => { setPoloId(v); setQ(""); setStateFilter("todos"); setOnlyPending(false); setTab("relacao"); }}
            q={q} onQ={setQ} filter={stateFilter} onFilter={(f) => { setStateFilter(f); setTab("relacao"); }} counts={countsOf(rows)} showSituation={paymentReady && !!(view && view.cycle)} showFilters={tab === "relacao"}
            extra={tab === "relacao" ? <BoardActions admin={!!me.admin} showSend={poloId !== "all"} firstStep={steps[0].tab} onOpen={setTab} /> : null} />
        )}
        {uiV2 && ov.polos.length > 0 && tab !== "relacao" && (
          <BoardSubHeader tab={tab} steps={steps} admin={!!me.admin} backText={poloId === "all" ? "Voltar aos polos" : "Voltar aos alunos"} onBack={() => setTab("relacao")} onStep={setTab} />
        )}
        {!ov.polos.length ? <EmptyState title="Nenhum polo para você." text="A coordenação vê só os boletos dos próprios polos." /> : uiV2 && poloId === "all" && !SETTINGS_TABS.includes(tab) ? (
          <PolosBoard summary={summary} failed={sumFailed} onRetry={loadSummary} noMoney={deskOnly} onPolo={(v) => { setPoloId(v); setTab("relacao"); }} />
        ) : (
          <>
            {uiV2 && tab === "relacao" && (
              <PoloReason polo={selectedSummary} onCode={isStrictAdmin(user) ? () => history.push("/configuracoes?secao=boletos") : null} onMonth={me.admin ? () => setTab("config") : null} />
            )}
            {uiV2 ? (
              tab === "relacao" && !viewFailed && !(view && !view.cycle) && (
                <PoloSummary totals={view ? stripTotals : null} paymentReady={paymentReady} noMoney={deskOnly} pending={view && view.pending ? view.pending.length : 0}
                  pendingStudents={Object.keys(reasons).length} onlyPending={onlyPending} showPending={!!(view && view.cycle)} onPending={() => setOnlyPending((v) => !v)} />
              )
            ) : (
              <>
                {!viewFailed && !(view && !view.cycle) && <PaymentStrip title={poloName} totals={stripTotals} allPolos={allPolosLine} paymentReady={paymentReady} noMoney={deskOnly} />}
                {sumFailed ? <ErrorState title="Não foi possível carregar o resumo dos polos." onRetry={loadSummary} compact /> : !summary ? <Skeleton height={120} style={{ borderRadius: 14 }} /> : <PoloCards noMoney={deskOnly} polos={summary.polos} poloId={poloId} onPick={setPoloId} />}
              </>
            )}
            {!uiV2 && <Paper variant="outlined" className={classes.card} style={{ padding: 0 }}>
              <Tabs value={tab} onChange={(e, v) => setTab(v)} variant="scrollable" scrollButtons="auto" indicatorColor="primary" textColor="primary">
                <Tab value="relacao" label={`Alunos${view && view.cycle ? ` (${view.students.length})` : ""}`} />
                {me.admin && <Tab value="importar" label="Importar" />}
                {!deskOnly && <Tab value="conferir" label={`Conferir PDFs${view && view.cycle ? ` (${loose.length})` : ""}`} />}
                <Tab value="lotes" label="Lotes" />
                <Tab value="pendencias" label={`Pendências${view && view.pending ? ` (${view.pending.length})` : ""}`} />
                {me.admin && <Tab value="config" label="Polos e números" />}
                <Tab value="janelas" label="Janelas do SIAA" />
              </Tabs>
            </Paper>}

            {tab === "janelas" && <CollectWindows clean={uiV2} admin={!!me.admin} polos={ov.polos} focusId={Number(new URLSearchParams(search).get("janela")) || null} />}

            {tab === "config" && me.admin && (
              <>
                <MonthPolos clean={uiV2} month={month} onSaved={() => { setMarks((v) => v + 1); refresh(); }} />
                <Senders clean={uiV2} />
              </>
            )}

            {tab === "importar" && me.admin && (
              <>
                <RelacaoSiaaImport clean={uiV2} month={month} canEdit reloadKey={marks} onDone={refresh} />
                <Paper variant="outlined" className={classes.card}>
                  <div className={classes.h}>Importar</div>
                  <AreaHint clean={uiV2} area="Importar" line="O arquivo e o CPF não vão ao servidor." className={classes.hint}>1. A relação de alunos do polo no SIAA (WACDREL19), lida aqui no navegador: só os dados vão ao servidor, nunca o arquivo nem o CPF. 2. Os PDFs dos boletos (vários PDFs ou um .zip). O sistema lê o RGM, o valor e o vencimento de cada um e confere.</AreaHint>
                  <div className={classes.row}>
                    <Button variant="outlined" disabled={busy || !readRelation} onClick={() => relationRef.current && relationRef.current.click()}>Relação do SIAA</Button>
                    <Button variant="outlined" disabled={busy} onClick={() => pdfRef.current && pdfRef.current.click()}>PDFs dos boletos</Button>
                    <Button color="primary" variant="contained" disabled={busy || !view || !view.cycle} onClick={() => createBatch("mensal")}>Montar lote do mês</Button>
                    <Button disabled={busy || !view || !view.cycle || !c.cobrancas} onClick={() => createBatch("cobranca")}>Montar lote dos em aberto</Button>
                    {progress && <span className={classes.hint}>{progress}</span>}
                  </div>
                </Paper>
              </>
            )}
            {me.admin && (
              <>
                <input ref={relationRef} type="file" accept=".xlsx,.xlsm,.xls" hidden onChange={onRelation} />
                <input ref={studentPdfRef} type="file" accept=".pdf,application/pdf" hidden onChange={onStudentPdf} />
                <input ref={pdfRef} type="file" accept=".pdf,.zip,application/pdf,application/zip" multiple hidden onChange={onPdfs} />
                <input ref={chargePdfRef} type="file" accept=".pdf,application/pdf" hidden onChange={onChargePdf} />
              </>
            )}

            {tab === "lotes" && (
              <Paper variant="outlined" className={classes.card}>
                <div className={classes.row}>
                  <div className={classes.h}>Lotes</div>
                  <TextField select size="small" variant="outlined" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} style={{ minWidth: 190 }}>
                    <MenuItem value="mes">Deste polo e mês</MenuItem>
                    <MenuItem value="todos">De outros meses e polos</MenuItem>
                  </TextField>
                </div>
                {batchFilter === "mes" ? (
                  view && view.batches && view.batches.length > 0 ? view.batches.map((x) => (
                    <div key={x.id} className={classes.row}>
                      <Button size="small" onClick={() => setBatchId(x.id)}>Lote {x.id}</Button>
                      <span>{KIND[x.kind] || x.kind} · {STATUS[x.status] || x.status} · {x.students} aluno(s){deskOnly ? "" : ` · ${brl(x.totalCents)}`}</span>
                      {x.status === "rascunho" && !view.cycle.selected && <span className={classes.hint}>parado: o polo está fora do envio do mês</span>}
                    </div>
                  )) : <EmptyState title="Nenhum lote neste polo e mês." text={me.admin ? "Importe a relação e os PDFs e monte o lote." : ""} />
                ) : (
                  otherBatches.length ? otherBatches.map((x) => (
                    <div key={x.id} className={classes.row}>
                      <Button size="small" onClick={() => setBatchId(x.id)}>Lote {x.id}</Button>
                      <span>{(ov.polos.find((p) => p.id === x.poloId) || {}).name || "-"} · {x.month} · {KIND[x.kind] || x.kind} · {STATUS[x.status] || x.status} · {x.students} aluno(s)</span>
                    </div>
                  )) : <EmptyState title="Nenhum lote de outros meses ou polos." text="" />
                )}
              </Paper>
            )}

            {tab === "relacao" && (viewFailed || !view || view.cycle ? (
              uiV2 ? (
                <>
                {onlyPending && view && view.cycle && !Object.keys(reasons).length ? <EmptyState title="Nenhuma pendência." text="" /> :
                <StudentList key={poloId} reasons={onlyPending ? reasons : null} rows={rows} filtered={shownRows(rows, { q, filter: paymentReady ? stateFilter : "todos" }).filter((r) => !onlyPending || reasons[r.id])} loading={!view && !viewFailed} failed={viewFailed} onRetry={loadCycle} me={me} busy={busy} importedAt={view && view.cycle ? view.cycle.statusImportedAt : null}
                  onExport={exportCsv} onClear={() => { setQ(""); setStateFilter("todos"); setOnlyPending(false); }} noPdf={deskOnly} noMoney={deskOnly} actions={studentActions} paymentReady={paymentReady} onTab={(t) => { if (t === "pendencias") setOnlyPending(true); else setTab(t); }} />}
                {onlyPending && view && view.cycle && <WithoutPdf month={month} poloId={poloId} admin={!!me.admin} refreshKey={view.counts ? view.counts.ok + view.counts.conferir : 0} />}
                </>
              ) : <StudentsPanel rows={rows} loading={!view && !viewFailed} failed={viewFailed} onRetry={loadCycle} me={me} busy={busy} importedAt={view && view.cycle ? view.cycle.statusImportedAt : null}
                onExport={exportCsv} noPdf={deskOnly} noMoney={deskOnly} actions={studentActions} paymentReady={paymentReady} />
            ) : (
              nothingImported
            ))}

            {(tab === "conferir" || tab === "pendencias") && (viewFailed ? <ErrorState title="Não foi possível carregar o mês." onRetry={loadCycle} /> : !view ? <BrandLoader size={28} /> : !view.cycle ? (
              nothingImported
            ) : (
              <>
                {tab === "conferir" && (
                  <div className={classes.stats}>
                    <Stat classes={classes} label="Alunos ativos" value={`${c.active} de ${c.students}`} />
                    <Stat classes={classes} label="Boletos conferidos" value={c.ok} />
                    <Stat classes={classes} label="Para conferir" value={c.conferir} />
                    <Stat classes={classes} label="Bloqueados" value={c.bloqueado} />
                    <Stat classes={classes} label="Ativos sem boleto" value={c.semBoleto} />
                    <Stat classes={classes} label="Sem contato" value={c.semContato} />
                    <Stat classes={classes} label="Sem situação no mês" value={c.semSituacao} />
                    <Stat classes={classes} label="Total conferido" value={brl(c.totalCents)} />
                  </div>
                )}

                {tab === "conferir" && (loose.length === 0 ? <EmptyState title="Nenhum PDF para conferir." text="" /> : (
                  <Paper variant="outlined" className={classes.card}>
                    <div className={classes.h}>PDFs para conferir ({loose.length})</div>
                    <div className={classes.hint}>Confira o PDF e corrija o RGM, o valor ou o vencimento. Um PDF bloqueado (duplicado, de outro polo ou de outro aluno) só pode ser removido.</div>
                    <div className={classes.tableWrap}>
                      <table className={classes.table}>
                        <thead><tr><th className={classes.cell}>Aluno</th><th className={classes.cell}>RGM lido</th><th className={classes.num}>Valor</th><th className={classes.cell}>Vencimento</th><th className={classes.cell}>Situação</th><th className={classes.cell} /></tr></thead>
                        <tbody>{loose.map((x) => (
                          <tr key={x.id}>
                            <td className={classes.cell}>{x.studentId ? nameOf(x.studentId) : "-"}</td>
                            <td className={classes.cell}>{x.rgm || "-"}</td>
                            <td className={classes.num}>{x.amountCents ? brl(x.amountCents) : "-"}</td>
                            <td className={classes.cell}>{brDate(x.dueDate)}</td>
                            <td className={classes.cell}>{CHECK[x.check] || x.check}{x.reason ? `: ${x.reason}` : ""}</td>
                            <td className={classes.cell} style={{ whiteSpace: "nowrap" }}>
                              {x.hasPdf && <Button size="small" onClick={() => openPdf(x.id)}>PDF</Button>}
                              {me.admin && x.check !== "bloqueado" && <Button size="small" disabled={busy} onClick={() => setFields({ id: x.id, withRgm: true, initial: { rgm: x.rgm || "", amount: x.amountCents ? (x.amountCents / 100).toFixed(2).replace(".", ",") : "", dueDate: x.dueDate || "" } })}>Conferir</Button>}
                              {me.admin && <Button size="small" disabled={busy} onClick={async () => { if (await confirmDialog({ title: "Remover este PDF?", message: "O arquivo é apagado. Para trocar, importe o PDF certo depois.", confirmText: "Remover" })) run(() => api.delete(`/billets/items/${x.id}`), "PDF removido."); }}>Remover</Button>}
                            </td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </Paper>
                ))}

                {tab === "pendencias" && <WithoutPdf month={month} poloId={poloId} admin={!!me.admin} refreshKey={view.counts ? view.counts.ok + view.counts.conferir : 0} />}
                {tab === "pendencias" && (view.pending && view.pending.length > 0 ? (
                  <Paper variant="outlined" className={classes.card}>
                    <div className={classes.h}>Pendências ({view.pending.length})</div>
                    {view.pending.slice(0, 200).map((p, i) => <div key={i} className={classes.hint}>{nameOf(p.studentId)}: {p.reason}</div>)}
                  </Paper>
                ) : <EmptyState title="Nenhuma pendência." text="" />)}
              </>
            ))}
          </>
        )}
      </div>
      {fields && (
        <FieldsDialog open title={fields.charge ? "Marcar mensalidade em aberto" : "Conferir o boleto"} initial={fields.initial} withRgm={!!fields.withRgm}
          onClose={() => setFields(null)}
          onSave={(v) => { const f = fields; setFields(null); if (f.charge) run(() => api.post(`${base}/charges`, { studentId: f.charge, amountCents: v.amountCents, dueDate: v.dueDate }), "Mensalidade em aberto marcada."); else run(() => api.put(`/billets/items/${f.id}/confirm`, v), "Boleto conferido."); }} />
      )}
      {noBillet && (
        <Dialog open onClose={() => setNoBillet(null)} fullWidth maxWidth="xs">
          <DialogTitle>Sem boleto: {noBillet.name}</DialogTitle>
          <DialogContent style={{ display: "grid", gap: 12 }}>
            <TextField select variant="outlined" size="small" label="Motivo" value={noBillet.reason} onChange={(e) => { const v = e.target.value; setNoBillet((c) => ({ ...c, reason: v })); }}>
              {Object.entries(NO_BILLET).map(([k, label]) => <MenuItem key={k} value={k}>{label}</MenuItem>)}
            </TextField>
            {noBillet.reason === "outro" && <TextField variant="outlined" size="small" label="Qual (sem dados do aluno)" value={noBillet.note} onChange={(e) => { const v = e.target.value; setNoBillet((c) => ({ ...c, note: v })); }} />}
            <div className={classes.hint}>O aluno fica fora do lote e aparece na conferência. Para um boleto de acordo, use “Anexar PDF”.</div>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setNoBillet(null)}>Cancelar</Button>
            <Button color="primary" variant="contained" disabled={!noBillet.reason || (noBillet.reason === "outro" && noBillet.note.trim().length < 5)} onClick={() => { const nb = noBillet; setNoBillet(null); run(() => api.put(`${base}/students/${nb.id}/no-billet`, { reason: nb.reason, note: nb.note }), "Marcado sem boleto."); }}>Salvar</Button>
          </DialogActions>
        </Dialog>
      )}
      <PayDialog open={!!payFor} mode={payFor && payFor.mode} name={payFor ? payFor.row.name : ""} busy={busy} onClose={() => setPayFor(null)} onConfirm={confirmPay} />
      {batchId && <BatchDialog id={batchId} me={me} onClose={closeBatch} onChanged={refresh} />}
    </MainContainer>
  );
};

export default Billets;
