import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import Button from "@material-ui/core/Button";
import Checkbox from "@material-ui/core/Checkbox";
import CircularProgress from "@material-ui/core/CircularProgress";
import Paper from "@material-ui/core/Paper";
import Typography from "@material-ui/core/Typography";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { fileBytes, planImport, readRelacao } from "./siaaRelacao";

// The polos of the month and the import of the SIAA relations (WACDREL19) of all of them at once (ESP-021 2A/2B; owner, 03/12: "deve ler quantos
// polos tem e selecionar quais irao enviar"). Contract: Shared/tecnologia/contrato_importacao_boletos.md.
// - lists the polos of the client with their SIAA code, the mark of the month and what was already imported (GET /billets/months/:month/polos);
// - the admin marks the polos that go into the month: the server keeps the complete list (PUT /billets/months/:month/selection) and refuses the
//   import, the PDFs and the batch of a polo not marked; a polo without SIAA code cannot be marked. The coordination only sees (no boxes);
// - several spreadsheets are read at once IN THE BROWSER, each polo found by the title; only the marked polos are sent, one JSON per polo
//   (POST /billets/cycles/:month/:poloId/statuses). The spreadsheet itself and the CPF never leave the browser.

const useStyles = makeStyles((theme) => ({
  card: { padding: theme.spacing(2), marginBottom: theme.spacing(2), borderRadius: 12 },
  h: { fontWeight: 700, marginBottom: theme.spacing(0.5) },
  hint: { fontSize: 13, color: theme.palette.text.secondary },
  wrap: { overflowX: "auto", marginTop: theme.spacing(1) },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5 },
  th: { textAlign: "left", padding: "6px 8px", borderBottom: `1px solid ${theme.palette.divider}`, whiteSpace: "nowrap" },
  td: { padding: "4px 8px", borderBottom: `1px solid ${theme.palette.divider}` },
  notices: { margin: theme.spacing(1.5, 0, 0), paddingLeft: theme.spacing(2.5), fontSize: 13, color: "#b45309" },
  bar: { display: "flex", alignItems: "center", gap: theme.spacing(1), marginTop: theme.spacing(1.5), flexWrap: "wrap" },
  ok: { color: "#15803d" },
  err: { color: "#dc2626" },
}));

const STATUS_TEXT = {
  pronto: "planilha carregada",
  nao_selecionado: "planilha carregada, polo não marcado",
  sem_planilha: "sem planilha",
  sem_codigo: "polo sem código do SIAA: cadastre o código para incluir",
  repetido: "mais de uma planilha: escolha só uma",
};

const linesText = (list) => list.slice(0, 20).map((x) => x.line).join(", ") + (list.length > 20 ? "..." : "");

const RelacaoSiaaImport = ({ month, canEdit = false, onDone }) => {
  const classes = useStyles();
  const inputRef = useRef(null);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [files, setFiles] = useState([]);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState({});

  const load = useCallback(() => {
    if (!/^\d{4}-\d{2}$/.test(month || "")) return;
    setFailed(false);
    api.get(`/billets/months/${month}/polos`).then(({ data: d }) => setData(d)).catch((e) => { toastError(e); setFailed(true); });
  }, [month]);
  useEffect(() => { setData(null); setFiles([]); setResults({}); load(); }, [load]);

  const polos = useMemo(() => (data && data.polos) || [], [data]);
  const marked = useMemo(() => polos.filter((p) => p.selected).map((p) => p.id), [polos]);
  const plan = useMemo(() => planImport({ files, polos, selectedPoloIds: marked, term: (data && data.term) || "" }), [files, polos, marked, data]);

  // the server keeps the COMPLETE list of the marked polos
  const saveMarks = async (poloIds) => {
    setBusy(true);
    try { const { data: d } = await api.put(`/billets/months/${month}/selection`, { poloIds }); setData(d); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const toggle = (id) => saveMarks(marked.map(String).includes(String(id)) ? marked.filter((x) => String(x) !== String(id)) : [...marked, id]);
  const markLoaded = () => saveMarks([...new Set([...marked, ...plan.polos.filter((p) => p.fileName && p.siaaCode).map((p) => p.id)])]);

  const addFiles = async (list) => {
    setReading(true);
    try {
      const read = [];
      for (const f of Array.from(list || [])) {
        // eslint-disable-next-line no-await-in-loop
        read.push(await readRelacao(await fileBytes(f), { fileName: f.name }));
      }
      setFiles((prev) => [...prev, ...read]);
      setResults({});
    } finally {
      setReading(false);
    }
  };
  const onFiles = (e) => {
    const list = Array.from(e.target.files || []);
    e.target.value = "";
    addFiles(list);
  };

  const send = async () => {
    setBusy(true);
    const out = {};
    try {
      for (const u of plan.uploads) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const { data: d } = await api.post(`/billets/cycles/${month}/${u.poloId}/statuses`, u.body);
          out[u.poloId] = { ok: true, read: d.read, errors: Array.isArray(d.errors) ? d.errors : [], warnings: Array.isArray(d.warnings) ? d.warnings : [] };
        } catch (e) {
          const code = e.response && e.response.data && e.response.data.error;
          out[u.poloId] = { ok: false, code: code || "" };
        }
      }
    } finally {
      setResults(out);
      setFiles([]);
      setBusy(false);
      load();
      if (onDone) onDone();
    }
  };

  if (failed) return null;
  if (!data) return <Typography className={classes.hint}>Carregando os polos do mês...</Typography>;

  return (
    <Paper variant="outlined" className={classes.card} data-testid="siaa-polos">
      <div className={classes.h}>Polos do mês</div>
      <div className={classes.hint}>
        Semestre do ciclo: {data.term}. {canEdit ? "Marque os polos que entram no envio deste mês: polo não marcado não recebe nenhuma mensagem nem link." : "Só o administrador marca os polos do envio."}
      </div>
      {canEdit && (
        <div className={classes.bar}>
          <Button variant="outlined" disabled={busy || reading} onClick={() => inputRef.current && inputRef.current.click()}>Escolher as relações do SIAA</Button>
          <Button disabled={busy || !plan.polos.some((p) => p.fileName && p.siaaCode && !p.selected)} onClick={markLoaded}>Marcar os polos com planilha</Button>
          <Button color="primary" variant="contained" disabled={busy || reading || plan.uploads.length === 0} onClick={send}>
            {busy ? <CircularProgress size={16} /> : `Importar ${plan.uploads.length} polo(s) marcado(s)`}
          </Button>
          {reading && <CircularProgress size={16} />}
          <input ref={inputRef} data-testid="siaa-files" type="file" multiple accept=".xlsx,.xlsm,.xls" hidden onChange={onFiles} />
        </div>
      )}
      {canEdit && <div className={classes.hint}>Uma planilha por polo (WACDREL19: .xlsx, .xlsm ou .xls), várias de uma vez. Elas são lidas aqui, no navegador: o arquivo e o CPF não vão ao servidor.</div>}

      <div className={classes.wrap}>
        <table className={classes.table}>
          <thead>
            <tr>
              <th className={classes.th}>{canEdit ? "Marcar" : "Marcado"}</th>
              <th className={classes.th}>Polo</th>
              <th className={classes.th}>Código SIAA</th>
              <th className={classes.th}>Planilha</th>
              <th className={classes.th}>Importada</th>
              <th className={classes.th}>Resultado</th>
            </tr>
          </thead>
          <tbody>
            {plan.polos.map((p) => {
              const r = results[p.id];
              return (
                <tr key={p.id} data-testid={`polo-${p.id}`}>
                  <td className={classes.td}>
                    {canEdit
                      ? <Checkbox size="small" checked={p.selected} disabled={!p.siaaCode || busy} onChange={() => toggle(p.id)} inputProps={{ "aria-label": `Marcar o polo ${p.name}` }} />
                      : (p.selected ? "sim" : "não")}
                  </td>
                  <td className={classes.td}>{p.name}</td>
                  <td className={classes.td}>{p.siaaCode || "—"}</td>
                  <td className={classes.td}>{STATUS_TEXT[p.status] || p.status}{p.students ? ` (${p.students} aluno(s))` : ""}</td>
                  <td className={classes.td}>{p.imported ? `sim (${p.imported.term})` : "não"}</td>
                  <td className={classes.td}>
                    {r && r.ok && (
                      <span className={classes.ok}>
                        importado: {r.read} lido(s)
                        {r.errors.length ? <span className={classes.err}> · {r.errors.length} linha(s) recusada(s): {linesText(r.errors)}</span> : null}
                        {r.warnings.length ? ` · ${r.warnings.length} com ressalva: ${linesText(r.warnings)}` : ""}
                      </span>
                    )}
                    {r && !r.ok && <span className={classes.err}>não importado{r.code ? ` (${r.code})` : ""}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {plan.notices.length > 0 && (
        <ul className={classes.notices} data-testid="siaa-notices">
          {plan.notices.map((n, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <li key={i}>{n.fileName ? `${n.fileName}: ` : ""}{n.message}{n.line ? ` (linha ${n.line})` : ""}</li>
          ))}
        </ul>
      )}
    </Paper>
  );
};

export default RelacaoSiaaImport;
