import React, { useMemo, useRef, useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import Button from "@material-ui/core/Button";
import Checkbox from "@material-ui/core/Checkbox";
import CircularProgress from "@material-ui/core/CircularProgress";
import Typography from "@material-ui/core/Typography";

import { fileBytes, planImport, readRelacao, sheetLineOf } from "./siaaRelacao";

// The import of the SIAA relations (WACDREL19) of a cycle, for a client with 1 polo or many (ESP-021 item 2A; owner, 03/12: "deve ler quantos
// polos tem e selecionar quais irao enviar"). It lists the polos of the client with their SIAA code, marks which have a spreadsheet loaded,
// reads several spreadsheets at once IN THE BROWSER (one per polo, found by the title) and sends only the selected polos, one JSON per polo
// (onImport). A polo not selected sends nothing: no message, no link. The spreadsheet itself never leaves the browser.
// Props: polos [{ id, name, siaaCode }], semester ("2026/2"), imported [{ poloId, semester, fileSha256 }] already in the cycle,
//        onSaveSelection(poloIds) (optional: keeps in the cycle which polos were selected), onImport({ poloId, body }) -> the server's answer.

const useStyles = makeStyles(theme => ({
  drop: { display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: theme.spacing(2.5, 2), borderRadius: 12, border: `2px dashed ${theme.palette.divider}`, cursor: "pointer", textAlign: "center", color: theme.palette.text.secondary },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5, marginTop: theme.spacing(2) },
  th: { textAlign: "left", padding: "6px 8px", borderBottom: `1px solid ${theme.palette.divider}`, whiteSpace: "nowrap" },
  td: { padding: "4px 8px", borderBottom: `1px solid ${theme.palette.divider}` },
  notices: { margin: theme.spacing(1.5, 0, 0), paddingLeft: theme.spacing(2.5), fontSize: 13, color: theme.palette.warning ? theme.palette.warning.dark : "#b45309" },
  bar: { display: "flex", alignItems: "center", gap: theme.spacing(1), marginTop: theme.spacing(2), flexWrap: "wrap" },
  ok: { color: "#15803d" },
  err: { color: "#dc2626" },
}));

const STATUS_TEXT = {
  pronto: "planilha carregada",
  nao_selecionado: "planilha carregada (não selecionado)",
  sem_planilha: "sem planilha",
  sem_codigo: "sem código SIAA: fora do ciclo",
  repetido: "mais de uma planilha: envie só uma",
};

const RelacaoSiaaImport = ({ polos = [], semester = "", imported = [], onSaveSelection, onImport }) => {
  const classes = useStyles();
  const inputRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [selected, setSelected] = useState([]);
  const [reading, setReading] = useState(false);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState({});

  const plan = useMemo(() => planImport({ files, polos, selectedPoloIds: selected, semester, imported }), [files, polos, selected, semester, imported]);
  const selectable = p => !!String(p.siaaCode || "").trim();

  const addFiles = async list => {
    setReading(true);
    try {
      const read = [];
      for (const f of Array.from(list || [])) {
        // eslint-disable-next-line no-await-in-loop
        read.push(await readRelacao(await fileBytes(f), { fileName: f.name }));
      }
      setFiles(prev => [...prev, ...read]);
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const toggle = id => setSelected(prev => (prev.map(String).includes(String(id)) ? prev.filter(x => String(x) !== String(id)) : [...prev, id]));
  const selectLoaded = () => setSelected(plan.polos.filter(p => p.fileName && selectable(p) && p.status !== "repetido").map(p => p.id));

  const send = async () => {
    setSending(true);
    const out = {};
    try {
      if (onSaveSelection) await onSaveSelection(selected.filter(id => selectable(polos.find(p => String(p.id) === String(id)) || {})));
      for (const u of plan.uploads) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const answer = (await onImport({ poloId: u.poloId, body: u.body })) || {};
          const errors = Array.isArray(answer.errors) ? answer.errors : [];
          out[u.poloId] = { ok: true, errors: errors.map(e => ({ line: sheetLineOf(u, e.line), code: e.code || e.error || "" })) };
        } catch (e) {
          out[u.poloId] = { ok: false };
        }
      }
    } finally {
      setResults(out);
      setSending(false);
    }
  };

  return (
    <div>
      <div className={classes.drop} role="button" tabIndex={0} onClick={() => inputRef.current && inputRef.current.click()} onKeyDown={e => { if (e.key === "Enter" && inputRef.current) inputRef.current.click(); }}>
        <Typography variant="body2"><b>Escolher as planilhas do SIAA</b> (uma por polo; pode escolher várias de uma vez)</Typography>
        <Typography variant="caption">Relação de alunos matriculados por polo (WACDREL19): .xlsx, .xlsm ou .xls. A planilha é lida aqui, no navegador; ela não é enviada ao servidor.</Typography>
        <input ref={inputRef} data-testid="siaa-files" type="file" multiple accept=".xlsx,.xlsm,.xls" hidden onChange={e => addFiles(e.target.files)} />
      </div>
      {reading && <CircularProgress size={18} />}

      <table className={classes.table}>
        <thead>
          <tr>
            <th className={classes.th}>Enviar</th>
            <th className={classes.th}>Polo</th>
            <th className={classes.th}>Código SIAA</th>
            <th className={classes.th}>Planilha</th>
            <th className={classes.th}>Alunos</th>
            <th className={classes.th}>Resultado</th>
          </tr>
        </thead>
        <tbody>
          {plan.polos.map(p => {
            const r = results[p.id];
            return (
              <tr key={p.id} data-testid={`polo-${p.id}`}>
                <td className={classes.td}>
                  <Checkbox size="small" checked={p.selected || selected.map(String).includes(String(p.id))} disabled={!selectable(p) || sending} onChange={() => toggle(p.id)} inputProps={{ "aria-label": `Enviar o polo ${p.name}` }} />
                </td>
                <td className={classes.td}>{p.name}</td>
                <td className={classes.td}>{p.siaaCode || "—"}</td>
                <td className={classes.td}>{STATUS_TEXT[p.status] || p.status}</td>
                <td className={classes.td}>{p.students || "—"}</td>
                <td className={classes.td}>
                  {r && r.ok && <span className={classes.ok}>importado{r.errors.length ? ` · ${r.errors.length} linha(s) recusada(s): ${r.errors.map(e => (e.line ? `linha ${e.line}` : "linha ?")).join(", ")}` : ""}</span>}
                  {r && !r.ok && <span className={classes.err}>falhou; tente de novo</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {plan.notices.length > 0 && (
        <ul className={classes.notices} data-testid="siaa-notices">
          {plan.notices.map((n, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <li key={i}>{n.fileName ? `${n.fileName}: ` : ""}{n.message}{n.line ? ` (linha ${n.line})` : ""}</li>
          ))}
        </ul>
      )}

      <div className={classes.bar}>
        <Button size="small" onClick={selectLoaded} disabled={sending}>Marcar os polos com planilha</Button>
        <Button size="small" variant="contained" color="primary" disabled={sending || reading || plan.uploads.length === 0} onClick={send}>
          {sending ? <CircularProgress size={16} /> : `Importar ${plan.uploads.length} polo(s) selecionado(s)`}
        </Button>
        <Typography variant="caption">Polo não selecionado não recebe nenhuma mensagem nem link.</Typography>
      </div>
    </div>
  );
};

export default RelacaoSiaaImport;
