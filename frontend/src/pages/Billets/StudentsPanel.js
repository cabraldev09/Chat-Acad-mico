import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, IconButton, InputAdornment, MenuItem, TextField, Tooltip, makeStyles, useMediaQuery, useTheme } from "@material-ui/core";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Download, Search, Undo2 } from "lucide-react";

import { EmptyState, ErrorState, Skeleton } from "../../components/ui";
import { StatusBadge } from "./BilletParts";
import { CHANNEL_SHORT, NO_PAYMENT_TEXT, SEND_INFO, SORTS, STATE, STATE_INFO, STATE_ORDER, filterRows, hasSituation, paidLate, sortRows } from "./billetStatus";
import { brDate, brl, when } from "./format";

// A relação de alunos do polo: nome, RGM, curso, canal, envio, vencimento, valor e situação do pagamento, com busca, filtro por situação
// e ordenação. No computador é uma tabela; no celular, uma lista de cartões. Detalhes e ações de cada aluno abrem na própria linha.
const PAGE = 50;
const NO_BILLET = { nao_existem_boletos: "Não existem boletos no SIAA", acordo_sem_2a_via: "Acordo sem 2ª via", outro: "Outro" };
const CHECK = { ok: "Conferido", conferir: "Conferir", bloqueado: "Bloqueado", sem_boleto: "Sem boleto" };

export const useStudentStyles = makeStyles((theme) => ({
  root: { display: "grid", gap: theme.spacing(1.5), minWidth: 0 },
  head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "4px 12px" },
  h: { fontWeight: 700, fontSize: 15 },
  hint: { fontSize: 12.5, color: "var(--text-2)" },
  tools: { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", minWidth: 0 },
  // campo e botão lado a lado têm a mesma altura (40 px)
  search: { flex: "1 1 220px", minWidth: 0, "& .MuiOutlinedInput-root": { height: 40 } },
  select: { flex: "0 1 190px", minWidth: 150, "& .MuiOutlinedInput-root": { height: 40 } },
  control: { height: 40 },
  tableWrap: { overflowX: "auto", minWidth: 0, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5 },
  th: { padding: "10px 8px", textAlign: "left", fontSize: 12, fontWeight: 650, color: "var(--text-2)", background: "var(--surface-2)", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" },
  td: { padding: "10px 8px", borderTop: "1px solid var(--line)", verticalAlign: "middle", textAlign: "left" },
  tdNum: { padding: "10px 8px", borderTop: "1px solid var(--line)", verticalAlign: "middle", textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  name: { fontWeight: 600, maxWidth: 230, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  course: { maxWidth: 230, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12, color: "var(--text-2)" },
  muted: { color: "var(--text-2)" },
  actions: { display: "flex", gap: 4, justifyContent: "flex-end", flexWrap: "nowrap", whiteSpace: "nowrap" },
  detailRow: { background: "var(--surface-2)" },
  detail: { display: "grid", gap: 12, padding: "12px 16px", minWidth: 0 },
  facts: { display: "grid", gap: "8px 16px", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", fontSize: 13 },
  fact: { display: "grid", gap: 1, minWidth: 0 },
  factL: { fontSize: 11.5, color: "var(--text-2)", fontWeight: 600 },
  btns: { display: "flex", flexWrap: "wrap", gap: 6 },
  cards: { display: "grid", gap: 10, minWidth: 0 },
  card: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14, padding: "12px 14px", display: "grid", gap: 10, minWidth: 0 },
  cardTop: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, minWidth: 0 },
  cardName: { fontWeight: 650, fontSize: 14.5, minWidth: 0, overflowWrap: "anywhere" },
  cardGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 12px", fontSize: 13, minWidth: 0 },
  more: { display: "flex", justifyContent: "center" },
  stateCell: { display: "grid", gap: 3, justifyItems: "start", minWidth: 0 },
  note: { fontSize: 11, color: "var(--text-2)", lineHeight: 1.2 },
}));

// a lista vira cartões no celular e também quando a área da tabela fica estreita (menos de 900 px), pela largura medida da própria área
const NARROW = 900;
export const useNarrow = (ref) => {
  const theme = useTheme();
  const media = useMediaQuery(theme.breakpoints.down("sm"));
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setWidth(el.getBoundingClientRect().width);
    read();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return media || (width > 0 && width < NARROW);
};

// o selo da situação e, quando precisa, a legenda ("Pagamento não verificado", "Sem confirmação de pagamento")
const StateCell = ({ state, classes }) => (
  <div className={classes.stateCell}>
    <StatusBadge state={state} />
    {STATE_INFO[state] && STATE_INFO[state].note ? <span className={classes.note}>{STATE_INFO[state].note}</span> : null}
  </div>
);

const Fact = ({ label, children, classes }) => <div className={classes.fact}><span className={classes.factL}>{label}</span><span>{children}</span></div>;

export const Details = ({ row, me, busy, actions, classes, noMoney, showAll = false }) => {
  const st = row.student;
  const bl = row.billet;
  const ch = row.charge;
  const contact = [st.hasWhatsapp ? "WhatsApp" : null, st.hasEmail ? "E-mail" : null].filter(Boolean).join(", ") || "Sem contato";
  return (
    <div className={classes.detail}>
      <div className={classes.facts}>
        {showAll && <Fact classes={classes} label="Curso">{row.course || "-"}</Fact>}
        {showAll && !noMoney && <Fact classes={classes} label="Valor">{row.amountCents ? brl(row.amountCents) : "-"}</Fact>}
        {showAll && !noMoney && <Fact classes={classes} label="Vencimento">{brDate(row.dueDate)}</Fact>}
        {showAll && <Fact classes={classes} label="Envio">{row.send ? SEND_INFO[row.send] || row.send : "-"}</Fact>}
        {showAll && <Fact classes={classes} label="Canal">{row.channel ? CHANNEL_SHORT[row.channel] || row.channel : "-"}</Fact>}
        <Fact classes={classes} label="Situação no SIAA">{st.siaaStatus || <span className={classes.muted}>sem situação no mês</span>}</Fact>
        <Fact classes={classes} label="Conta como ativo">{st.active === null || st.active === undefined ? "-" : st.active ? "Sim" : "Não"}{st.adjusted ? " (ajustado à mão)" : ""}</Fact>
        <Fact classes={classes} label="Contato">{contact}{st.optOut ? " · pediu para não receber" : ""}{st.hasWhatsapp && !st.talkedBefore ? " · nunca conversou" : ""}</Fact>
        <Fact classes={classes} label="Opt-in do WhatsApp">{st.optIn ? (st.optInSource === "admin" ? "Sim (registrado à mão)" : "Sim (matrícula)") : "Não"}</Fact>
        <Fact classes={classes} label="Conferência do boleto">{bl ? (bl.check === "sem_boleto" ? `Sem boleto: ${NO_BILLET[bl.noBilletReason] || "outro"}` : CHECK[bl.check] || bl.check) : "Sem boleto"}</Fact>
        {row.paidAt && <Fact classes={classes} label="Pago em">{brDate(row.paidAt)}{paidLate(bl) ? " (depois do vencimento)" : ""}{bl && bl.paidSource ? ` · baixa ${bl.paidSource === "manual" ? "feita à mão" : bl.paidSource === "planilha" ? "por planilha" : "pela tela do SIAA"}` : ""}</Fact>}
        {row.sentAt && <Fact classes={classes} label="Enviado em">{when(row.sentAt)}</Fact>}
        {ch && !noMoney && <Fact classes={classes} label="Em aberto">{brl(ch.amountCents)} · {brDate(ch.dueDate)}{ch.hasPdf ? "" : " · sem PDF"}</Fact>}
      </div>
      {me.admin && (
        <div className={classes.btns}>
          {st.active !== null && st.active !== undefined && <Button size="small" variant="outlined" disabled={busy} onClick={() => actions.adjust(st)}>Ajustar</Button>}
          <Button size="small" variant="outlined" disabled={busy} onClick={() => actions.optIn(st)}>{st.optIn ? "Retirar opt-in" : "Opt-in"}</Button>
          {st.active && (!bl || bl.check === "sem_boleto") && <Button size="small" variant="outlined" disabled={busy} onClick={() => actions.attachPdf(st)}>Anexar PDF</Button>}
          {st.active && !bl && <Button size="small" variant="outlined" disabled={busy} onClick={() => actions.noBillet(st)}>Sem boleto</Button>}
          {st.active && !ch && <Button size="small" variant="outlined" disabled={busy} onClick={() => actions.charge(st)}>Cobrar</Button>}
          {ch && !ch.hasPdf && <Button size="small" variant="outlined" disabled={busy} onClick={() => actions.chargePdf(ch)}>PDF do em aberto</Button>}
          {row.state === STATE.pago && hasSituation(row) && actions.paymentOn !== false && <Button size="small" variant="outlined" disabled={busy} startIcon={<Undo2 size={14} aria-hidden="true" />} onClick={() => actions.undo(row)}>Desfazer a baixa</Button>}
        </div>
      )}
    </div>
  );
};

const StudentsPanel = ({ rows, loading, failed, onRetry, me, busy, importedAt, onExport, actions, noPdf, noMoney, paymentReady = true }) => {
  const classes = useStudentStyles();
  const root = useRef(null);
  const narrow = useNarrow(root);
  const [q, setQ] = useState("");
  const [state, setState] = useState("todos");
  const [sort, setSort] = useState("nome");
  const [dir, setDir] = useState("asc");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(null);

  const counts = useMemo(() => {
    const c = {};
    rows.forEach((r) => { c[r.state] = (c[r.state] || 0) + 1; });
    return c;
  }, [rows]);
  const list = useMemo(() => sortRows(filterRows(rows, { q, state }), sort, dir), [rows, q, state, sort, dir]);
  const visible = list.slice(0, shown);

  // um único elemento fixo mede a largura, seja qual for o estado (carregando, erro ou lista)
  const wrap = (node) => <div ref={root} style={{ minWidth: 0 }}>{node}</div>;
  if (failed) return wrap(<ErrorState title="Não foi possível carregar a relação de alunos." onRetry={onRetry} />);
  if (loading) {
    return wrap(
      <div className={classes.root} data-testid="students-loading" aria-busy="true">
        <Skeleton height={40} style={{ borderRadius: 10 }} />
        {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} height={narrow ? 120 : 44} style={{ borderRadius: 10 }} />)}
      </div>
    );
  }

  // a baixa só existe quando o servidor trouxe a situação deste boleto (sem ela, a rota da baixa nem existe)
  // e quando a baixa manual está ligada (billets_payment_check_enabled; desligada, o servidor responde 409)
  const canPay = (r) => paymentReady && me.admin && hasSituation(r) && actions.paymentOn !== false && r.billet && ![STATE.pago, STATE.cancelado, STATE.semBoleto, STATE.aguardando].includes(r.state);
  const toggle = (id) => setOpen((cur) => (cur === id ? null : id));
  const send = (r) => (r.send ? SEND_INFO[r.send] || r.send : "-");
  const channel = (r) => (r.channel ? CHANNEL_SHORT[r.channel] || r.channel : "-");

  const rowButtons = (r, expanded) => (
    <>
      {!noPdf && r.billet && r.billet.hasPdf && <Button size="small" onClick={() => actions.openPdf(r.billet.id)} aria-label={`PDF de ${r.name}`}>PDF</Button>}
      {canPay(r) && <Button size="small" color="primary" variant="outlined" disabled={busy} onClick={() => actions.pay(r)} aria-label={`Dar baixa em ${r.name}`}>Dar baixa</Button>}
      {/* mantém o lugar do botão para as colunas de ações ficarem alinhadas na tabela */}
      {!narrow && paymentReady && me.admin && !canPay(r) && <span aria-hidden="true" style={{ width: 84, flex: "0 0 auto" }} />}
      <Tooltip title={expanded ? "Fechar detalhes" : "Ver detalhes"}>
        <IconButton size="small" aria-expanded={expanded} aria-label={`Detalhes de ${r.name}`} onClick={() => toggle(r.id)}>{expanded ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}</IconButton>
      </Tooltip>
    </>
  );

  return wrap(
    <div className={classes.root} data-testid="students-panel">
      <div className={classes.head}>
        <div className={classes.h}>Alunos do polo ({rows.length})</div>
        <div className={classes.hint}>{importedAt ? `Relação do SIAA importada em ${when(importedAt)}.` : ""}</div>
      </div>
      {!paymentReady && <div className={classes.hint} role="status" data-testid="no-payment">{NO_PAYMENT_TEXT}</div>}
      <div className={classes.tools}>
        <TextField className={classes.search} variant="outlined" size="small" placeholder="Buscar por nome ou RGM" value={q} inputProps={{ "aria-label": "Buscar aluno por nome ou RGM" }}
          onChange={(e) => { const v = e.target.value; setQ(v); setShown(PAGE); }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} aria-hidden="true" /></InputAdornment> }} />
        {paymentReady && <TextField select className={classes.select} variant="outlined" size="small" label="Situação" value={state} onChange={(e) => { const v = e.target.value; setState(v); setShown(PAGE); }}>
          <MenuItem value="todos">Todas ({rows.length})</MenuItem>
          {STATE_ORDER.filter((s) => counts[s]).map((s) => <MenuItem key={s} value={s}>{STATE_INFO[s].label} ({counts[s]})</MenuItem>)}
        </TextField>}
        <TextField select className={classes.select} variant="outlined" size="small" label="Ordenar por" value={sort} onChange={(e) => { const v = e.target.value; setSort(v); }}>
          {Object.entries(SORTS).filter(([k]) => paymentReady || k !== "situacao").map(([k, label]) => <MenuItem key={k} value={k}>{label}</MenuItem>)}
        </TextField>
        <Tooltip title={dir === "asc" ? "Crescente" : "Decrescente"}>
          <IconButton className={classes.control} style={{ width: 40 }} aria-label={dir === "asc" ? "Ordem crescente: trocar para decrescente" : "Ordem decrescente: trocar para crescente"} onClick={() => setDir((d) => (d === "asc" ? "desc" : "asc"))}>
            {dir === "asc" ? <ArrowUp size={18} aria-hidden="true" /> : <ArrowDown size={18} aria-hidden="true" />}
          </IconButton>
        </Tooltip>
        {rows.length > 0 && <Button className={classes.control} variant="outlined" startIcon={<Download size={16} aria-hidden="true" />} onClick={onExport}>Exportar CSV</Button>}
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Nenhum aluno cadastrado neste polo." text="" />
      ) : list.length === 0 ? (
        <EmptyState title="Nenhum aluno encontrado." text="Mude a busca ou a situação escolhida." action={<Button size="small" onClick={() => { setQ(""); setState("todos"); }}>Limpar filtros</Button>} />
      ) : narrow ? (
        <div className={classes.cards} role="list" aria-label="Alunos do polo">
          {visible.map((r) => {
            const expanded = open === r.id;
            return (
              <div key={r.id} role="listitem" className={classes.card}>
                <div className={classes.cardTop}>
                  <div style={{ minWidth: 0 }}>
                    <div className={classes.cardName}>{r.name}</div>
                    <div className={classes.hint}>RGM {r.rgm || "-"}{r.course ? ` · ${r.course}` : ""}</div>
                  </div>
                  {paymentReady && <StateCell state={r.state} classes={classes} />}
                </div>
                <div className={classes.cardGrid}>
                  <Fact classes={classes} label="Envio">{send(r)}</Fact>
                  <Fact classes={classes} label="Canal">{channel(r)}</Fact>
                  {!noMoney && <Fact classes={classes} label="Vencimento">{brDate(r.dueDate)}</Fact>}
                  {!noMoney && <Fact classes={classes} label="Valor">{r.amountCents ? brl(r.amountCents) : "-"}</Fact>}
                </div>
                <div className={classes.btns} style={{ alignItems: "center" }}>{rowButtons(r, expanded)}</div>
                {expanded && <Details row={r} me={me} busy={busy} actions={actions} classes={classes} noMoney={noMoney} />}
              </div>
            );
          })}
        </div>
      ) : (
        <div className={classes.tableWrap}>
          <table className={classes.table}>
            <thead>
              <tr>
                <th className={classes.th} scope="col">Aluno e curso</th>
                <th className={classes.th} scope="col">RGM</th>
                <th className={classes.th} scope="col">Canal</th>
                <th className={classes.th} scope="col">Envio</th>
                {!noMoney && <th className={classes.th} scope="col">Vencimento</th>}
                {!noMoney && <th className={classes.th} style={{ textAlign: "right" }} scope="col">Valor</th>}
                {paymentReady && <th className={classes.th} scope="col">Situação</th>}
                <th className={classes.th} scope="col"><span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const expanded = open === r.id;
                return (
                  <React.Fragment key={r.id}>
                    <tr>
                      <td className={classes.td}><div className={classes.name} title={r.name}>{r.name}</div><div className={classes.course} title={r.course}>{r.course || ""}</div></td>
                      <td className={classes.td}>{r.rgm || "-"}</td>
                      <td className={classes.td}>{channel(r)}</td>
                      <td className={classes.td}>{send(r)}</td>
                      {!noMoney && <td className={classes.td}>{brDate(r.dueDate)}</td>}
                      {!noMoney && <td className={classes.tdNum}>{r.amountCents ? brl(r.amountCents) : "-"}</td>}
                      {paymentReady && <td className={classes.td}><StateCell state={r.state} classes={classes} /></td>}
                      <td className={classes.td}><div className={classes.actions}>{rowButtons(r, expanded)}</div></td>
                    </tr>
                    {expanded && <tr className={classes.detailRow}><td colSpan={4 + (noMoney ? 0 : 2) + (paymentReady ? 1 : 0) + 1} style={{ padding: 0, borderTop: "1px solid var(--line)" }}><Details row={r} me={me} busy={busy} actions={actions} classes={classes} noMoney={noMoney} /></td></tr>}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {list.length > shown && (
        <div className={classes.more}><Button variant="outlined" className={classes.control} onClick={() => setShown((n) => n + PAGE)}>Mostrar mais ({list.length - shown})</Button></div>
      )}
    </div>
  );
};

export default StudentsPanel;
