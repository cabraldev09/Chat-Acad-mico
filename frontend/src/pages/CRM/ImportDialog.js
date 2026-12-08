import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, Typography, CircularProgress } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import { activePipelines } from "./pipelines";

// the columns of the lead the import knows (the server reads these keys); a custom field goes as "cf:<code>"
const STANDARD = [
  ["name", "Nome"], ["phone", "Telefone"], ["email", "E-mail"], ["course", "Curso"], ["city", "Cidade"], ["state", "UF"],
  ["source", "Origem"], ["modality", "Modalidade"], ["shift", "Turno"], ["entryTerm", "Ingresso"], ["notes", "Observações"],
];
const HEADERS = {
  nome: "name", name: "name", telefone: "phone", celular: "phone", whatsapp: "phone", phone: "phone",
  email: "email", "e-mail": "email", curso: "course", course: "course", cidade: "city", city: "city",
  uf: "state", estado: "state", origem: "source", source: "source", modalidade: "modality",
  turno: "shift", ingresso: "entryTerm", observacoes: "notes", "observações": "notes", obs: "notes",
};
// "legítimo interesse" and "consentimento" (CrmServices/LeadImport on the server): only the management marks one
const LEGAL_BASES = [
  ["", "Não registrar (os leads não recebem campanhas)"],
  ["legitimo_interesse", "Contato profissional com legítimo interesse"],
  ["consentimento", "Consentimento da pessoa"],
];

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// the lines of the sheet: the header (when the first line has a known column) and the cells of each line
export const splitRows = (text, fields = []) => {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { headers: null, rows: [] };
  const delim = [";", "\t", ","].find((d) => lines[0].includes(d)) || ",";
  const split = (l) => l.split(delim).map((c) => c.trim().replace(/^"|"$/g, ""));
  const first = split(lines[0]);
  const hasHeader = first.some((h) => guessColumn(h, fields));
  return { headers: hasHeader ? first : null, rows: lines.slice(hasHeader ? 1 : 0).map(split) };
};

// the column a header goes to: a column of the lead, a custom field (by its code or its name) or nothing
export const guessColumn = (header, fields = []) => {
  const known = HEADERS[String(header || "").trim().toLowerCase()];
  if (known) return known;
  const h = fold(header);
  const field = (fields || []).filter((f) => f.active !== false).find((f) => fold(f.code) === h || fold(f.name) === h);
  return field ? `cf:${field.code}` : "";
};

export const buildItems = (rows, map) => rows.map((cells) => {
  const row = {};
  cells.forEach((v, i) => {
    const to = map[i];
    if (!to || !v) return;
    if (to.startsWith("cf:")) row.customFields = { ...(row.customFields || {}), [to.slice(3)]: v };
    else row[to] = v;
  });
  return row;
});

// kept for the callers of before: the lines as items, with the columns guessed
export const parseLeads = (text, fields = []) => {
  const { headers, rows } = splitRows(text, fields);
  const map = headers ? headers.map((h) => guessColumn(h, fields)) : ["name", "phone", "email", "course"];
  return buildItems(rows, map);
};

const useStyles = makeStyles((theme) => ({
  section: { marginTop: theme.spacing(2) },
  columns: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: theme.spacing(1), marginTop: theme.spacing(1) },
  row: { display: "flex", flexWrap: "wrap", gap: theme.spacing(1), alignItems: "center", marginTop: theme.spacing(1) },
  errors: { margin: "6px 0 0", paddingLeft: 18, color: theme.palette.warning ? theme.palette.warning.dark : theme.palette.error.main, fontSize: 13 },
  report: { marginTop: theme.spacing(1.5), fontSize: 14 },
}));

const ImportDialog = ({ open, onClose, onDone }) => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [fields, setFields] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [overrides, setOverrides] = useState({});
  const [pipelineId, setPipelineId] = useState("");
  const [legalBasis, setLegalBasis] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    Promise.all([api.get("/crm/lead-fields"), api.get("/crm/pipelines").catch(() => ({ data: [] }))])
      .then(([f, p]) => {
        setFields((Array.isArray(f.data) ? f.data : []).filter((x) => x.active !== false));
        setPipelines(activePipelines(Array.isArray(p.data) ? p.data : []));
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (open) load(); }, [open, load]);

  const sheet = useMemo(() => splitRows(text, fields), [text, fields]);
  const headerKey = (sheet.headers || []).join("|");
  // a new header line: the columns chosen by hand start over
  useEffect(() => { setOverrides({}); }, [headerKey]);
  const map = sheet.headers
    ? sheet.headers.map((h, i) => (overrides[i] !== undefined ? overrides[i] : guessColumn(h, fields)))
    : ["name", "phone", "email", "course"];
  const items = useMemo(() => buildItems(sheet.rows, map), [sheet, map.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    setBusy(true);
    try {
      const body = { items };
      if (pipelineId) body.pipelineId = Number(pipelineId);
      if (manager && legalBasis) body.legalBasis = legalBasis;
      const { data } = await api.post("/leads/import", body);
      setReport(data);
      toast.success(`${data.created} novos, ${data.updated} atualizados`);
      onDone && onDone();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  const close = () => { setText(""); setReport(null); setOverrides({}); setPipelineId(""); setLegalBasis(""); onClose(); };

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth>
      <DialogTitle>Importar leads</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="textSecondary" gutterBottom>
          Cole as linhas ou envie um .csv. Cabeçalhos aceitos: nome, telefone, email, curso, cidade, uf, origem, modalidade, turno, ingresso
          e o código ou o nome de um campo próprio. Sem cabeçalho, a ordem é nome; telefone; email; curso. Quem já existe (mesmo telefone ou
          e-mail) é atualizado, não duplicado.
        </Typography>
        <TextField fullWidth multiline rows={7} variant="outlined" value={text} onChange={(e) => setText(e.target.value)}
          placeholder={"nome;telefone;email;curso\nMaria Souza;(11) 99999-0000;maria@email.com;Direito"} />
        <Button component="label" variant="outlined" size="small" style={{ marginTop: 8 }}>
          Escolher arquivo CSV
          <input hidden type="file" accept=".csv,.txt" onChange={async (e) => { e && e.persist && e.persist(); const input = e.target; const f = input.files[0]; if (f) setText(await f.text()); input.value = ""; }} />
        </Button>
        {text && <Typography variant="caption" color="textSecondary" style={{ marginLeft: 8 }}>{items.length} linhas reconhecidas</Typography>}

        {loading && <div className={classes.section}><CircularProgress size={18} /> <Typography variant="caption" color="textSecondary">Carregando os campos próprios…</Typography></div>}
        {failed && (
          <div className={classes.row} role="alert">
            <Typography variant="body2" color="error">Não foi possível carregar os campos próprios. A importação dos campos do lead continua possível.</Typography>
            <Button size="small" variant="outlined" onClick={load}>Tentar de novo</Button>
          </div>
        )}

        {sheet.headers && (
          <div className={classes.section}>
            <Typography variant="subtitle2">Colunas</Typography>
            <Typography variant="caption" color="textSecondary">Escolha para onde vai cada coluna. Campos próprios são criados em CRM, Configurações, Campos e listas.</Typography>
            <div className={classes.columns}>
              {sheet.headers.map((h, i) => (
                <TextField key={`${i}-${h}`} select fullWidth size="small" variant="outlined" label={h || `Coluna ${i + 1}`}
                  value={map[i] || ""} onChange={(e) => { const value = e.target.value; setOverrides((o) => ({ ...o, [i]: value })); }}
                  SelectProps={{ native: true }} InputLabelProps={{ shrink: true }} inputProps={{ "aria-label": `Coluna ${h}` }}>
                  <option value="">Não importar</option>
                  <optgroup label="Lead">
                    {STANDARD.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </optgroup>
                  {fields.length > 0 && (
                    <optgroup label="Campos próprios">
                      {fields.map((f) => <option key={f.code} value={`cf:${f.code}`}>{f.name}</option>)}
                    </optgroup>
                  )}
                </TextField>
              ))}
            </div>
          </div>
        )}

        {(pipelines.length > 1 || manager) && (
          <div className={classes.columns} style={{ marginTop: 16 }}>
            {pipelines.length > 1 && (
              <TextField id="import-pipeline" select fullWidth size="small" variant="outlined" label="Funil" value={pipelineId}
                onChange={(e) => setPipelineId(e.target.value)} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}>
                <option value="">O funil de sempre</option>
                {pipelines.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
              </TextField>
            )}
            {manager && (
              <TextField id="import-legal-basis" select fullWidth size="small" variant="outlined" label="Base legal para campanhas" value={legalBasis}
                onChange={(e) => setLegalBasis(e.target.value)} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
                helperText="Quem já pediu para sair continua sem receber.">
                {LEGAL_BASES.map(([k, label]) => <option key={k || "none"} value={k}>{label}</option>)}
              </TextField>
            )}
          </div>
        )}

        {report && (
          <div className={classes.report}>
            <b>{report.created}</b> criados · <b>{report.updated}</b> atualizados · <b>{report.skipped}</b> ignorados
            {report.consent && (
              <div>
                {report.consent.recorded} com base legal registrada
                {report.consent.kept > 0 && ` · ${report.consent.kept} já tinham autorização`}
                {report.consent.optOut > 0 && ` · ${report.consent.optOut} pediram para sair e continuam sem receber`}
              </div>
            )}
            {report.errors.length > 0 && <ul className={classes.errors}>{report.errors.map((e) => (<li key={e}>{e}</li>))}</ul>}
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={close}>Fechar</Button>
        <Button variant="contained" color="primary" onClick={run} disabled={busy || !items.length}>
          {busy ? <CircularProgress size={18} /> : "Importar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ImportDialog;
