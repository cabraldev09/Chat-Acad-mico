import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import Button from "@material-ui/core/Button";
import CircularProgress from "@material-ui/core/CircularProgress";
import Paper from "@material-ui/core/Paper";
import Typography from "@material-ui/core/Typography";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { i18n } from "../../translate/i18n";
import { fileBytes, planImport, readRelacao } from "./siaaRelacao";
import { AreaHint } from "./AreaHint";

// The polos of the month and the import of the SIAA relations (WACDREL19) of all of them at once (ESP-021 2A/2B; owner, 03/12: "deve ler quantos
// polos tem e selecionar quais irao enviar"). Contract: Shared/tecnologia/contrato_importacao_boletos.md.
// - lists the polos of the client with their SIAA code, the mark of the month and what was already imported (GET /billets/months/:month/polos);
// - the admin marks the polos that go into the month in MonthPolos (PUT /billets/months/:month/selection); this card reads the marks of the
//   server again when they are saved (reloadKey). The server refuses the import, the PDFs and the batch of a polo not marked. The coordination
//   only sees the polos and the marks (it never picks files or imports);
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

// "planilha carregada" only for a polo whose spreadsheet goes (or went) in: read now for a marked polo, or already imported in the month
const STATUS_TEXT = {
  pronto: "planilha carregada",
  carregada: "planilha carregada",
  nao_selecionado: "polo não marcado: a planilha não será importada",
  sem_planilha: "sem planilha",
  sem_codigo: "polo sem código do SIAA: cadastre o código para incluir",
  repetido: "mais de uma planilha: escolha só uma",
};

// why the server refused a polo: the same Portuguese text of the error everywhere (translate/languages/pt.js, backendErrors); an unknown code
// shows itself
const refusalText = (code) => (code && i18n.exists(`backendErrors.${code}`) ? i18n.t(`backendErrors.${code}`) : code);

const linesText = (list) => list.slice(0, 20).map((x) => x.line).join(", ") + (list.length > 20 ? "..." : "");

const RelacaoSiaaImport = ({ month, canEdit = false, reloadKey = 0, onDone, clean = false }) => {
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
  // the marks were saved: read them again, keeping the spreadsheets already read
  useEffect(() => { if (reloadKey) load(); }, [reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const polos = useMemo(() => (data && data.polos) || [], [data]);
  const marked = useMemo(() => polos.filter((p) => p.selected).map((p) => p.id), [polos]);
  const plan = useMemo(() => planImport({ files, polos, selectedPoloIds: marked, term: (data && data.term) || "" }), [files, polos, marked, data]);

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
      <div className={classes.h}>Relações do SIAA dos polos marcados</div>
      <AreaHint clean={clean} area="Relações do SIAA" line={canEdit ? "Polo não marcado não recebe nada." : ""} className={classes.hint}>
        Semestre do ciclo: {data.term}. {canEdit ? "Só os polos marcados acima são importados: polo não marcado não recebe nenhuma mensagem nem link." : "O administrador marca os polos do envio e importa as relações."}
        {clean && canEdit ? " Uma planilha por polo (WACDREL19: .xlsx, .xlsm ou .xls), várias de uma vez. Elas são lidas aqui, no navegador: o arquivo e o CPF não vão ao servidor." : ""}
      </AreaHint>
      {canEdit && (
        <div className={classes.bar}>
          <Button variant="outlined" disabled={busy || reading} onClick={() => inputRef.current && inputRef.current.click()}>Escolher as relações do SIAA</Button>
          <Button color="primary" variant="contained" disabled={busy || reading || plan.uploads.length === 0} onClick={send}>
            {busy ? <CircularProgress size={16} /> : `Importar ${plan.uploads.length} polo(s) marcado(s)`}
          </Button>
          {reading && <CircularProgress size={16} />}
          <input ref={inputRef} data-testid="siaa-files" type="file" multiple accept=".xlsx,.xlsm,.xls" hidden onChange={onFiles} />
        </div>
      )}
      {canEdit && !clean && <div className={classes.hint}>Uma planilha por polo (WACDREL19: .xlsx, .xlsm ou .xls), várias de uma vez. Elas são lidas aqui, no navegador: o arquivo e o CPF não vão ao servidor.</div>}

      <div className={classes.wrap}>
        <table className={classes.table}>
          <thead>
            <tr>
              <th className={classes.th}>Marcado</th>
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
                  <td className={classes.td} data-testid={`marcado-${p.id}`}>{p.selected ? "sim" : "não"}</td>
                  <td className={classes.td}>{p.name}</td>
                  <td className={classes.td}>{p.siaaCode || "—"}</td>
                  <td className={classes.td} data-testid={`planilha-${p.id}`}>{p.status === "carregada" ? `planilha ${p.imported.term} carregada` : STATUS_TEXT[p.status] || p.status}{p.status === "pronto" && p.students ? ` (${p.students} aluno(s))` : ""}</td>
                  <td className={classes.td}>{p.imported ? `sim (${p.imported.term})` : "não"}</td>
                  <td className={classes.td}>
                    {r && r.ok && (
                      <span className={classes.ok}>
                        importado: {r.read} lido(s)
                        {r.errors.length ? <span className={classes.err}> · {r.errors.length} linha(s) recusada(s): {linesText(r.errors)}</span> : null}
                        {r.warnings.length ? ` · ${r.warnings.length} com ressalva: ${linesText(r.warnings)}` : ""}
                      </span>
                    )}
                    {r && !r.ok && <span className={classes.err}>não importado{r.code ? `: ${refusalText(r.code)}` : ""}</span>}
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
