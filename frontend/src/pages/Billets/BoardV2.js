import React, { useMemo, useRef, useState } from "react";
import { Button, IconButton, InputAdornment, MenuItem, Popover, TextField, makeStyles } from "@material-ui/core";
import { ArrowDown, ArrowUp, ChevronRight, Download, HelpCircle, MoreHorizontal, Search } from "lucide-react";

import { EmptyState, ErrorState, Skeleton } from "../../components/ui";
import { ProgressBar, StatusBadge } from "./BilletParts";
import { useNarrow } from "./StudentsPanel";
import StudentSheet from "./StudentSheet";
import { CHANNEL_SHORT, NO_PAYMENT_TEXT, SEND_INFO, SORTS, pct, sortRows, sumPolos } from "./billetStatus";
import { FILTERS, countsOf, mainAction, poloReason, poloRows, shownRows, stateText } from "./boardModel";
import { brDate, brl, when } from "./format";

// Boletos limpos (ESP-025, T17, atrás da chave ui_v2_boletos): uma linha no alto (mês, polo, busca, situação, ajuda), um resumo curto no lugar
// dos cartões e a lista com uma ação por aluno. As funções de sempre continuam: nas abas e em "Mais opções" de cada linha.
const PAGE = 50;
const useStyles = makeStyles((theme) => ({
  top: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--sp-2)", minWidth: 0 },
  month: { flex: "0 1 210px", minWidth: 200, "& .MuiOutlinedInput-root": { height: "var(--ctl-h)" } },
  polo: { flex: "0 1 220px", minWidth: 160, "& .MuiOutlinedInput-root": { height: "var(--ctl-h)" } },
  search: { flex: "1 1 200px", minWidth: 0, "& .MuiOutlinedInput-root": { height: "var(--ctl-h)" } },
  chips: { display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 },
  chip: { minHeight: 32, padding: "0 12px", borderRadius: 999, border: "1px solid var(--line-strong)", background: "var(--surface)", color: "var(--text-1)", font: "inherit", fontSize: "var(--fs-sm)", cursor: "pointer", [theme.breakpoints.down("sm")]: { minHeight: "var(--touch-min)" } },
  chipOn: { background: "var(--accent-softer)", borderColor: "var(--accent-strong)", fontWeight: 600 },
  help: { width: "var(--ctl-h)", height: "var(--ctl-h)" },
  helpPaper: { width: 340, maxWidth: "calc(100vw - 24px)", padding: theme.spacing(2), display: "grid", gap: theme.spacing(1), fontSize: 13.5 },
  strip: { display: "grid", gap: 6, padding: "var(--sp-2) var(--sp-3)", minWidth: 0 },
  stripTop: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "2px 12px", fontSize: "var(--fs-sm)" },
  muted: { fontSize: "var(--fs-xs)", color: "var(--text-2)" },
  notice: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "var(--sp-2)", padding: "var(--sp-2) var(--sp-3)", fontSize: "var(--fs-sm)" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: "var(--fs-sm)" },
  th: { padding: "8px 12px", textAlign: "left", fontSize: "var(--fs-xs)", fontWeight: 600, color: "var(--text-2)", borderBottom: "1px solid var(--line)" },
  td: { padding: "10px 12px", borderTop: "1px solid var(--line)", verticalAlign: "middle" },
  link: { border: 0, background: "transparent", padding: 0, minHeight: 32, font: "inherit", fontWeight: 600, color: "var(--text-1)", textAlign: "left", cursor: "pointer", textDecoration: "underline", textUnderlineOffset: 3 },
  row: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto auto", alignItems: "center", gap: "var(--sp-2)", padding: "var(--sp-2) var(--sp-3)", borderTop: "1px solid var(--line)", "&:first-child": { borderTop: 0 } },
  rowNarrow: { gridTemplateColumns: "minmax(0, 1fr) auto" },
  who: { display: "grid", minWidth: 0, minHeight: "var(--ctl-h)", alignContent: "center", border: 0, background: "transparent", padding: 0, color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer" },
  name: { minWidth: 0, fontWeight: 600, overflowWrap: "anywhere" },
  action: { height: "var(--ctl-h)", whiteSpace: "nowrap" },
  sub: { fontSize: "var(--fs-xs)", fontWeight: 400, color: "var(--text-2)", overflowWrap: "anywhere" },
  reason: { fontSize: "var(--fs-xs)", fontWeight: 600, color: "var(--ink-warn)", overflowWrap: "anywhere" },
  tools: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--sp-2)", minWidth: 0 },
  sort: { width: 170, "& .MuiOutlinedInput-root": { height: "var(--ctl-h)" } },
  list: { minWidth: 0, overflow: "hidden" },
  foot: { display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--sp-2)", alignItems: "center" },
}));

const HELP = [
  "Pago: o servidor registrou a baixa. “Pago (informado)” é um aviso de pagamento ainda sem baixa.",
  "A vencer: dentro do prazo e sem baixa.",
  "Vencido: o prazo passou sem confirmação de pagamento. Não quer dizer que o aluno não pagou.",
  "Fora do envio: sem boleto, aguardando a conferência do PDF ou cancelado.",
  "A planilha do SIAA é lida no navegador: o arquivo e o CPF não vão ao servidor.",
];

export const BoardTop = ({ month, onMonth, polos, poloId, onPolo, q, onQ, filter, onFilter, counts, showSituation, showFilters = true, extra = null }) => {
  const classes = useStyles();
  const [help, setHelp] = useState(null);
  return (
    <div className={classes.top} data-testid="board-top">
      <TextField className={classes.month} variant="outlined" size="small" type="month" label="Mês" InputLabelProps={{ shrink: true }} value={month} onChange={(e) => { const v = e.target.value; onMonth(v); }} />
      <TextField select className={classes.polo} variant="outlined" size="small" label="Polo" value={poloId} onChange={(e) => { const v = e.target.value; onPolo(v); }} data-testid="polo-select">
        {polos.length > 1 && <MenuItem value="all">Todos</MenuItem>}
        {polos.map((p) => <MenuItem key={p.id} value={String(p.id)}>{p.name}</MenuItem>)}
      </TextField>
      {poloId !== "all" && showFilters && (
        <>
          <TextField className={classes.search} variant="outlined" size="small" placeholder="Buscar por nome ou RGM" value={q} inputProps={{ "aria-label": "Buscar aluno por nome ou RGM" }}
            onChange={(e) => { const v = e.target.value; onQ(v); }} InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} aria-hidden="true" /></InputAdornment> }} />
          {showSituation && (
            <div className={classes.chips} role="group" aria-label="Situação">
              {FILTERS.filter((f) => !f.rare || counts[f.key] > 0).map((f) => (
                <button key={f.key} type="button" className={`${classes.chip} ${filter === f.key ? classes.chipOn : ""}`} aria-pressed={filter === f.key} onClick={() => onFilter(f.key)}>
                  {f.label} ({counts[f.key] || 0})
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <IconButton className={classes.help} aria-label="Ajuda sobre os boletos" aria-haspopup="dialog" aria-expanded={!!help} onClick={(e) => setHelp(e.currentTarget)}><HelpCircle size={18} aria-hidden="true" /></IconButton>
      {extra}
      <Popover open={!!help} anchorEl={help} onClose={() => setHelp(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} classes={{ paper: classes.helpPaper }}>
        {HELP.map((t) => <div key={t}>{t}</div>)}
      </Popover>
    </div>
  );
};

// "Todos": uma tabela curta por polo; clicar escolhe o polo
export const PolosBoard = ({ summary, failed, onRetry, onPolo, noMoney = false }) => {
  const classes = useStyles();
  if (failed) return <ErrorState title="Não foi possível carregar o resumo dos polos." onRetry={onRetry} />;
  if (!summary) return <Skeleton height={160} style={{ borderRadius: 14 }} />;
  const rows = poloRows(summary.polos);
  const all = sumPolos(summary.polos);
  return (
    <>
      {all.known > 0 && (
        <div className={`ui-card ${classes.strip}`} data-testid="board-summary">
          <div className={classes.stripTop}><strong>Todos os polos: {all.totals.paid} de {all.totals.total} pagos ({pct(all.totals.paid, all.totals.total)}%)</strong>{!noMoney && <span className={classes.muted}>{brl(all.totals.paidCents)} pagos de {brl(all.totals.totalCents)}</span>}</div>
          <ProgressBar value={pct(all.totals.paid, all.totals.total)} label="Pagos em todos os polos" />
          {all.partial && <div className={classes.muted}>Alguns polos ainda não têm dados de pagamento.</div>}
        </div>
      )}
      <div className={`ui-card ${classes.list}`} style={{ overflowX: "auto" }}>
        <table className={classes.table} aria-label="Polos do mês">
          <thead><tr><th className={classes.th} scope="col">Polo</th><th className={classes.th} scope="col">Pagos</th><th className={classes.th} scope="col">Situação</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td className={classes.td}><button type="button" className={classes.link} onClick={() => onPolo(String(p.id))}>{p.name}</button></td>
                <td className={classes.td}>{p.pay ? `${p.pay.paid} de ${p.pay.total}` : `${p.students} aluno(s)`}</td>
                <td className={classes.td}>{p.reason || (p.imported ? "No envio do mês" : "Nada importado")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};

// por que o polo está fora, com o que fazer: o código SIAA só para quem abre Configurações > Boletos; o envio do mês, para o administrador.
// Aparece mesmo sem nada importado (o polo sem código nunca tem).
export const PoloReason = ({ polo, onCode, onMonth }) => {
  const classes = useStyles();
  const reason = poloReason(polo);
  if (!reason) return null;
  const action = !polo.siaaCode ? onCode && ["Preencher o código", onCode] : onMonth && ["Polos e números", onMonth];
  return (
    <div className={`ui-card ${classes.notice}`} role="status" data-testid="polo-reason">
      <span>{reason}</span>
      {action && <Button size="small" variant="outlined" className={classes.action} onClick={action[1]}>{action[0]}</Button>}
    </div>
  );
};

// o resumo curto do polo escolhido e o aviso das pendências
export const PoloSummary = ({ totals, paymentReady, noMoney, pending, pendingStudents, onlyPending, showPending, onPending }) => {
  const classes = useStyles();
  return (
    <>
      {!paymentReady ? (
        <div className={`ui-card ${classes.notice}`} role="status">{NO_PAYMENT_TEXT}</div>
      ) : totals ? (
        <div className={`ui-card ${classes.strip}`} data-testid="board-summary">
          <div className={classes.stripTop}>
            <strong>{totals.paid} de {totals.total} pagos ({pct(totals.paid, totals.total)}%)</strong>
            {!noMoney && <span className={classes.muted}>{brl(totals.paidCents)} pagos de {brl(totals.totalCents)}</span>}
          </div>
          <ProgressBar value={pct(totals.paid, totals.total)} label="Pagos no polo" />
        </div>
      ) : null}
      {showPending && (
        <div className={`ui-card ${classes.notice}`} data-testid="polo-pending">
          <span>{pending > 0 ? `${pending} pendência(s) em ${pendingStudents} aluno(s).` : "Sem pendências neste polo."}</span>
          <Button size="small" variant="outlined" className={classes.action} aria-pressed={onlyPending} onClick={onPending}>{onlyPending ? "Mostrar todos os alunos" : pending > 0 ? "Ver pendências" : "RGMs sem PDF"}</Button>
        </div>
      )}
    </>
  );
};

const ACTION_TEXT = { conferir: "Conferir PDF", baixa: "Dar baixa", pendencia: "Ver pendência", pdf: "Abrir PDF" };

// a lista: uma linha por aluno (no celular, um cartão), com a situação em texto e uma ação; "Mais opções" abre o resto na própria linha
export const StudentList = ({ rows, filtered, loading, failed, onRetry, me, busy, importedAt, onExport, onClear, actions, noPdf, noMoney, paymentReady, onTab, reasons = null }) => {
  const classes = useStyles();
  const root = useRef(null);
  const narrow = useNarrow(root);
  const [open, setOpen] = useState(null);
  const [shown, setShown] = useState(PAGE);
  // the row of the open student comes from the list of now: after a baixa or an adjustment the panel shows the new state
  const openRow = rows.find((r) => r.id === open) || null;
  const [sort, setSort] = useState("nome");
  const [dir, setDir] = useState("asc");
  // sem situação do servidor não se ordena por ela; a secretaria não ordena por valor nem por vencimento (a ordem contaria o que ela não vê)
  const sorts = Object.entries(SORTS).filter(([k]) => (paymentReady || k !== "situacao") && (!noMoney || (k !== "valor" && k !== "vencimento")));
  const ordered = useMemo(() => sortRows(filtered, sort, dir), [filtered, sort, dir]);
  const visible = useMemo(() => ordered.slice(0, shown), [ordered, shown]);
  const wrap = (node) => <div ref={root} style={{ minWidth: 0, display: "grid", gap: 12 }}>{node}</div>;

  if (failed) return wrap(<ErrorState title="Não foi possível carregar a relação de alunos." onRetry={onRetry} />);
  if (loading) return wrap(<div data-testid="students-loading" aria-busy="true" style={{ display: "grid", gap: 8 }}>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={52} style={{ borderRadius: 10 }} />)}</div>);
  if (rows.length === 0) return wrap(<EmptyState title="Nenhum aluno cadastrado neste polo." text="" />);

  const run = (kind, r) => {
    if (kind === "conferir") onTab("conferir");
    else if (kind === "pendencia") onTab("pendencias");
    else if (kind === "baixa") actions.pay(r);
    else actions.openPdf(r.billet.id);
  };

  return wrap(
    <div data-testid="students-panel" style={{ display: "grid", gap: 12, minWidth: 0 }}>
      <div className={classes.foot}>
        <span className={classes.muted}>{filtered.length} de {rows.length} aluno(s){importedAt ? ` · relação do SIAA de ${when(importedAt)}` : ""}</span>
        <div className={classes.tools}>
          <TextField select className={classes.sort} variant="outlined" size="small" label="Ordenar por" value={sort} onChange={(e) => { const v = e.target.value; setSort(v); }}>
            {sorts.map(([k, label]) => <MenuItem key={k} value={k}>{label}</MenuItem>)}
          </TextField>
          <IconButton className={classes.help} aria-label={dir === "asc" ? "Ordem crescente: trocar para decrescente" : "Ordem decrescente: trocar para crescente"} onClick={() => setDir((d) => (d === "asc" ? "desc" : "asc"))}>
            {dir === "asc" ? <ArrowUp size={18} aria-hidden="true" /> : <ArrowDown size={18} aria-hidden="true" />}
          </IconButton>
          <Button variant="outlined" className={classes.action} startIcon={<Download size={16} aria-hidden="true" />} onClick={() => onExport(ordered.map((r) => r.id))} disabled={!filtered.length}>Exportar CSV</Button>
        </div>
      </div>
      {filtered.length === 0 ? (
        <EmptyState title="Nenhum aluno com esse filtro" text="" action={<Button size="small" onClick={onClear}>Limpar filtros</Button>} />
      ) : (
        <div className={`ui-card ${classes.list}`} role="list" aria-label="Alunos do polo">
          {visible.map((r) => {
            const kind = mainAction(r, { admin: me.admin, paymentReady, paymentOn: actions.paymentOn !== false, noPdf });
            return (
              <div key={r.id} role="listitem">
                <div className={`${classes.row} ${narrow ? classes.rowNarrow : ""}`}>
                  <button type="button" className={classes.who} title={r.name} aria-haspopup="dialog" onClick={() => setOpen(r.id)}>
                    <span className={classes.name}>{r.name}</span>
                    <span className={classes.sub}>{[`RGM ${r.rgm || "-"}`, r.course].filter(Boolean).join(" · ")}</span>
                    <span className={classes.sub}>{[
                      !noMoney && r.dueDate ? `Vence ${brDate(r.dueDate)}` : null,
                      !noMoney && r.amountCents ? brl(r.amountCents) : null,
                      `Envio: ${r.send ? SEND_INFO[r.send] || r.send : "-"}`,
                      `Canal: ${r.channel ? CHANNEL_SHORT[r.channel] || r.channel : "-"}`,
                    ].filter(Boolean).join(" · ")}</span>
                    {reasons && reasons[r.id] && <span className={classes.reason}>Pendência: {reasons[r.id]}</span>}
                  </button>
                  {paymentReady ? <span style={narrow ? { gridColumn: "1" } : undefined}><StatusBadge state={r.state} label={stateText(r.state)} /></span> : <span />}
                  {kind ? <Button size="small" variant={kind === "baixa" ? "outlined" : "text"} color={kind === "baixa" ? "primary" : "default"} className={classes.action} disabled={busy && kind === "baixa"} aria-label={`${ACTION_TEXT[kind]}: ${r.name}`} onClick={() => run(kind, r)}>{ACTION_TEXT[kind]}</Button> : <span />}
                  <IconButton aria-label={`Mais opções de ${r.name}`} aria-haspopup="dialog" onClick={() => setOpen(r.id)}>{narrow ? <ChevronRight size={18} aria-hidden="true" /> : <MoreHorizontal size={18} aria-hidden="true" />}</IconButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <StudentSheet row={openRow} onClose={() => setOpen(null)} me={me} busy={busy} actions={actions} noPdf={noPdf} noMoney={noMoney} paymentReady={paymentReady} />
      {filtered.length > shown && <div style={{ display: "flex", justifyContent: "center" }}><Button variant="outlined" className={classes.action} onClick={() => setShown((n) => n + PAGE)}>Mostrar mais ({filtered.length - shown})</Button></div>}
    </div>
  );
};
