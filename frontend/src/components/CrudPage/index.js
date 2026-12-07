import React, { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "react-toastify";
import {
  Button,
  makeStyles,
  Paper,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  FormControlLabel,
  Switch,
  Typography,
  CircularProgress,
} from "@material-ui/core";
import { Edit, DeleteOutline } from "@material-ui/icons";
import { Autocomplete } from "@material-ui/lab";
import ColorSwatchPicker from "../ColorSwatchPicker";

import MainContainer from "../MainContainer";
import MainHeader from "../MainHeader";
import MainHeaderButtonsWrapper from "../MainHeaderButtonsWrapper";
import Title from "../Title";
import ResponsiveTable from "../ResponsiveTable";
import ConfirmationModal from "../ConfirmationModal";
import IconAction from "../IconAction";
import openSocket from "../../services/socket-io";
import api from "../../services/api";
import { CurrencyField } from "../MaskedFields";
import toastError from "../../errors/toastError";
import { EmptyState, ErrorState, Skeleton } from "../ui";

const useStyles = makeStyles((theme) => ({
  mainPaper: {
    flex: 1,
    padding: theme.spacing(1),
    overflowY: "scroll",
    ...theme.scrollbarStyles,
  },
  skeletons: { display: "grid", gap: theme.spacing(1), padding: theme.spacing(1) },
  field: { marginTop: theme.spacing(1) },
  hint: { opacity: 0.7, marginTop: theme.spacing(0.5) },
}));

const EmbeddedWrapper = ({ children }) => (
  <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>{children}</div>
);

// local datetime <-> <input type="datetime-local">
export const toLocalInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
};

const ContactPicker = ({ label, value, onChange, initial, required, helper }) => {
  const [options, setOptions] = useState(initial ? [initial] : []);
  const [input, setInput] = useState("");

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get("/contacts", { params: { searchParam: input, pageNumber: 1 } });
        setOptions((prev) => {
          const list = data.contacts || [];
          const keep = initial && !list.find((c) => c.id === initial.id) ? [initial] : [];
          return [...keep, ...list];
        });
      } catch (err) {
        // search is best effort
      }
    }, 300);
    return () => clearTimeout(t);
  }, [input, initial]);

  return (
    <Autocomplete
      options={options}
      getOptionLabel={(o) => `${o.name} (${o.number})`}
      getOptionSelected={(o, v) => o.id === v.id}
      value={options.find((o) => o.id === value) || null}
      onChange={(e, v) => onChange(v ? v.id : "")}
      onInputChange={(e, v, reason) => reason === "input" && setInput(v)}
      noOptionsText="Nenhum contato"
      renderInput={(params) => (
        <TextField {...params} label={label} variant="outlined" margin="dense" required={required} helperText={helper} />
      )}
    />
  );
};

const defaultValueFor = (f) => {
  if (f.default !== undefined) return f.default;
  if (f.type === "switch") return false;
  if (f.type === "multiselect") return [];
  return "";
};

/*
 fields: [{ name, label, type: text|textarea|number|select|switch|datetime|password|color|multiselect,
            options: [{value,label}], required, helper, multiline rows, hideOn: (values)=>bool, invalid: (value, values)=>bool }]
 columns: [{ header, field | render(row) }]
*/
const CrudPage = ({
  title,
  endpoint,
  columns,
  fields,
  addLabel = "Adicionar",
  socketEvent,
  mapIn,
  mapOut,
  rowActions,
  headerExtra,
  canEdit = () => true,
  canDelete = () => true,
  dialogWidth = "sm",
  emptyText = "Nada cadastrado ainda.",
  reloadKey,
  embedded = false,
  // wizard: the form in steps [{ title, hint, fields: [names], review: (payload, values) => node }]; the last step saves.
  // saveActions: extra buttons of the last step ([{ key, label }]); onSaved(row, key) runs after saving with the saved row.
  wizard,
  saveActions = [],
  onSaved,
  // a search over the list (the texts of each row: search(row) => [texts]) and filters [{ key, label, options: [{ value, label }], match(row, value) }]
  search,
  searchPlaceholder = "Buscar",
  filters = [],
}) => {
  const classes = useStyles();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState({});
  const [rows, setRows] = useState([]);
  // the search ignores accents and capitals and takes the words in any order ("adm ead" finds "Administração · EAD")
  const fold = (v) => String(v == null ? "" : v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = rows.filter((row) =>
    (!words.length || !search || (() => { const hay = (search(row) || []).map(fold).join(" "); return words.every((w) => hay.includes(w)); })())
    && filters.every((f) => picked[f.key] === undefined || picked[f.key] === "" || f.match(row, picked[f.key])));
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const hasRows = useRef(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [step, setStep] = useState(0);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(endpoint);
      const list = Array.isArray(data) ? data : [];
      hasRows.current = list.length > 0;
      setRows(list);
      setFailed(false);
    } catch (err) {
      // with nothing on screen the failure is said in place (with "Tentar de novo"); a list already shown stays and warns
      if (hasRows.current) toastError(err);
      else setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  useEffect(() => {
    if (!socketEvent) return undefined;
    const socket = openSocket();
    socket.on(socketEvent, () => load());
    return () => socket.disconnect();
  }, [socketEvent, load]);

  const blank = () =>
    fields.reduce((acc, f) => ({ ...acc, [f.name]: defaultValueFor(f) }), {});

  const openNew = () => {
    setEditing(null);
    setValues(blank());
    setStep(0);
    setOpen(true);
  };

  const openEdit = (row) => {
    const base = blank();
    const incoming = mapIn ? mapIn(row) : row;
    fields.forEach((f) => {
      if (incoming[f.name] !== undefined && incoming[f.name] !== null) {
        base[f.name] = f.type === "datetime" ? toLocalInput(incoming[f.name]) : incoming[f.name];
      }
    });
    setEditing(row);
    setValues(base);
    setStep(0);
    setOpen(true);
  };

  // a required field left empty, or a field that says it is incomplete (invalid(value, values), for a custom field with parts)
  const missing = (names) => fields.find((f) => (!names || names.includes(f.name)) && !(f.hideOn && f.hideOn(values))
    && ((f.required && ["", undefined, null].includes(values[f.name])) || (f.invalid && f.invalid(values[f.name], values))));
  const buildPayload = () => {
    let payload = { ...values };
    Object.keys(payload).forEach((k) => k.endsWith("__label") && delete payload[k]);
    fields.forEach((f) => {
      if (f.type === "datetime" && payload[f.name]) {
        payload[f.name] = new Date(payload[f.name]).toISOString();
      }
      // (an empty number stays empty: a field that had no value never turns into 0)
      if (f.type === "number" && payload[f.name] !== "" && payload[f.name] !== null && payload[f.name] !== undefined) {
        payload[f.name] = Number(payload[f.name]);
      }
      // money in reais: a number, or null when the field was left empty (never "")
      if (f.type === "currency") {
        const empty = payload[f.name] === "" || payload[f.name] === null || payload[f.name] === undefined;
        payload[f.name] = empty ? (f.default !== undefined ? f.default : null) : Number(payload[f.name]);
      }
    });
    return mapOut ? mapOut(payload, editing) : payload;
  };
  const save = async (actionKey) => {
    const gap = missing();
    if (gap) {
      toast.error(`Preencha: ${gap.label}`);
      if (wizard) { const at = wizard.findIndex((w) => w.fields.includes(gap.name)); if (at >= 0) setStep(at); }
      return;
    }
    const payload = buildPayload();
    setSaving(true);
    try {
      const { data: saved } = editing ? await api.put(`${endpoint}/${editing.id}`, payload) : await api.post(endpoint, payload);
      toast.success("Salvo com sucesso");
      setOpen(false);
      load();
      if (onSaved) onSaved(saved && saved.id ? saved : { ...(editing || {}), ...payload }, typeof actionKey === "string" ? actionKey : null);
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await api.delete(`${endpoint}/${deleting.id}`);
      toast.success("Removido");
      load();
    } catch (err) {
      toastError(err);
    }
    setDeleting(null);
  };

  const set = (name, v) => setValues((prev) => ({ ...prev, [name]: v }));

  const renderField = (f) => {
    if (f.hideOn && f.hideOn(values)) return null;
    const common = {
      key: f.name,
      label: f.label,
      fullWidth: true,
      variant: "outlined",
      margin: "dense",
      required: f.required,
      helperText: f.helper,
      autoFocus: f === fields[0],
    };
    // free-form field: f.render(value, setValue, allValues) returns the element
    if (f.type === "custom") {
      return <div key={f.name} className={classes.field}>{f.render(values[f.name], (v) => set(f.name, v), values)}</div>;
    }
    // money in reais typed from the right (12145 = R$ 121,45)
    if (f.type === "currency") {
      const raw = values[f.name];
      return (
        <div key={f.name} className={classes.field}>
          <CurrencyField label={f.label} variant="outlined" margin="dense" fullWidth required={f.required} helperText={f.helper}
            value={raw === "" || raw === null || raw === undefined ? null : Number(raw)} onChange={(n) => set(f.name, n === null ? "" : n)} />
        </div>
      );
    }
    if (f.type === "switch") {
      return (
        <div key={f.name} className={classes.field}>
          <FormControlLabel
            control={
              <Switch
                color="primary"
                checked={!!values[f.name]}
                onChange={(e) => set(f.name, e.target.checked)}
              />
            }
            label={
              <span>
                {f.label}{" "}
                <b style={{ color: values[f.name] ? "var(--c-won)" : "var(--c-muted)", fontSize: 12, marginLeft: 4 }}>
                  {values[f.name] ? f.onLabel || "• ligado" : f.offLabel || "• desligado"}
                </b>
              </span>
            }
          />
          {f.helper && <Typography variant="caption" display="block" className={classes.hint}>{f.helper}</Typography>}
        </div>
      );
    }
    if (f.type === "color") {
      return (
        <div key={f.name} className={classes.field}>
          <ColorSwatchPicker
            label={f.label}
            value={values[f.name]}
            onChange={(v) => set(f.name, v)}
            previewText={values[f.previewFrom || "name"]}
          />
        </div>
      );
    }
    if (f.type === "file") {
      return (
        <div key={f.name} className={classes.field}>
          <Button variant="outlined" component="label" size="small">
            {values[f.name] ? "Trocar arquivo" : f.label}
            <input
              type="file"
              hidden
              onChange={async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                const form = new FormData();
                form.append("file", file);
                try {
                  const { data } = await api.post("/uploads", form);
                  set(f.name, data.filename);
                  set(`${f.name}__label`, data.originalname);
                } catch (err) {
                  toastError(err);
                }
              }}
            />
          </Button>
          {values[f.name] && (
            <>
              <span style={{ marginLeft: 8, fontSize: 13 }}>
                {values[`${f.name}__label`] || values[f.name]}
              </span>
              <Button size="small" onClick={() => set(f.name, "")}>remover</Button>
            </>
          )}
          {f.helper && <Typography variant="caption" display="block" className={classes.hint}>{f.helper}</Typography>}
        </div>
      );
    }
    if (f.type === "contact") {
      return (
        <ContactPicker
          key={f.name}
          label={f.label}
          required={f.required}
          helper={f.helper}
          value={values[f.name]}
          initial={editing && editing.contact}
          onChange={(v) => set(f.name, v)}
        />
      );
    }
    if (f.type === "combo") {
      // pick from the list or type a new value
      return (
        <Autocomplete
          key={f.name}
          freeSolo
          options={f.options || []}
          value={values[f.name] || ""}
          onChange={(e, v) => set(f.name, v || "")}
          onInputChange={(e, v, reason) => reason === "input" && set(f.name, v)}
          renderInput={(params) => (
            <TextField {...params} label={f.label} variant="outlined" margin="dense" fullWidth helperText={f.helper || "Escolha na lista ou digite uma nova"} required={f.required} />
          )}
        />
      );
    }
    if (f.type === "select" || f.type === "multiselect") {
      const multi = f.type === "multiselect";
      const empty = !(f.options || []).length;
      return (
        <TextField
          {...common}
          select
          InputLabelProps={{ shrink: true }}
          helperText={empty ? f.emptyText || "Nada cadastrado ainda." : f.helper}
          disabled={empty && !!f.disableWhenEmpty}
          SelectProps={{
            multiple: multi,
            displayEmpty: true,
            renderValue: multi
              ? (sel) => (sel.length ? sel.map((id) => ((f.options || []).find((o) => o.value === id) || {}).label || id).join(", ") : <span style={{ opacity: 0.6 }}>Todas</span>)
              : undefined,
          }}
          value={values[f.name] === null || values[f.name] === undefined ? "" : values[f.name]}
          onChange={(e) => set(f.name, e.target.value)}
        >
          {(f.options || []).map((o) => (
            <MenuItem key={String(o.value)} value={o.value}>
              {o.label}
            </MenuItem>
          ))}
        </TextField>
      );
    }
    if (f.type === "datetime") {
      return (
        <TextField
          {...common}
          type="datetime-local"
          InputLabelProps={{ shrink: true }}
          value={values[f.name] || ""}
          onChange={(e) => set(f.name, e.target.value)}
        />
      );
    }
    return (
      <TextField
        {...common}
        type={f.type === "number" ? "number" : f.type === "password" ? "password" : f.type === "color" ? "color" : "text"}
        multiline={f.type === "textarea"}
        rows={f.type === "textarea" ? f.rows || 4 : undefined}
        InputLabelProps={f.type === "color" ? { shrink: true } : undefined}
        value={values[f.name] === null || values[f.name] === undefined ? "" : values[f.name]}
        onChange={(e) => set(f.name, e.target.value)}
        inputProps={f.inputProps}
      />
    );
  };

  const Wrapper = embedded ? EmbeddedWrapper : MainContainer;

  return (
    <Wrapper>
      <ConfirmationModal
        title={deleting ? "Remover este item?" : ""}
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
      >
        Essa ação não pode ser desfeita.
      </ConfirmationModal>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth={dialogWidth} fullWidth scroll="paper">
        <DialogTitle>{editing ? "Editar" : addLabel}</DialogTitle>
        {wizard ? (
          <>
            <div className="ui-wizard" role="list" aria-label="Etapas">
              {wizard.map((w, i) => (
                <button key={w.title} type="button" role="listitem" aria-current={i === step ? "step" : undefined} className={`ui-wizard__step${i === step ? " is-on" : ""}${i < step ? " is-done" : ""}`}
                  onClick={() => { if (i <= step || !wizard.slice(0, i).some((x) => missing(x.fields))) setStep(i); }}>
                  <span className="ui-wizard__n">{i < step ? "✓" : i + 1}</span><span className="ui-wizard__t">{w.title}</span>
                </button>
              ))}
            </div>
            <DialogContent dividers>
              {wizard[step].hint && <div style={{ fontSize: 13, color: "var(--text-2)", marginBottom: 8 }}>{wizard[step].hint}</div>}
              {fields.filter((f) => wizard[step].fields.includes(f.name)).map(renderField)}
              {wizard[step].review && wizard[step].review(buildPayload(), values)}
            </DialogContent>
          </>
        ) : <DialogContent>{fields.map(renderField)}</DialogContent>}
        <DialogActions>
          <Button onClick={() => setOpen(false)} color="secondary" variant="outlined" disabled={saving}>
            Cancelar
          </Button>
          {wizard && step > 0 && <Button onClick={() => setStep(step - 1)} variant="outlined" disabled={saving}>Voltar</Button>}
          {wizard && step < wizard.length - 1 ? (
            <Button color="primary" variant="contained" onClick={() => { const gap = missing(wizard[step].fields); if (gap) toast.error(`Preencha: ${gap.label}`); else setStep(step + 1); }}>Próximo</Button>
          ) : (
            <>
              {wizard && saveActions.map((a) => <Button key={a.key} onClick={() => save(a.key)} color="primary" variant="outlined" disabled={saving}>{a.label}</Button>)}
              <Button onClick={() => save(null)} color="primary" variant="contained" disabled={saving}>
                {saving ? <CircularProgress size={20} /> : "Salvar"}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>

      <MainHeader>
        <Title>{title}</Title>
        <MainHeaderButtonsWrapper>
          {headerExtra}
          <Button variant="contained" color="primary" onClick={openNew}>
            {addLabel}
          </Button>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      {(search || filters.length > 0) && rows.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", margin: "0 0 10px" }}>
          {search && (
            <TextField size="small" variant="outlined" placeholder={searchPlaceholder} value={query} style={{ flex: "1 1 240px", minWidth: 0 }}
              onChange={(e) => { const v = e.target.value; setQuery(v); }} inputProps={{ "aria-label": searchPlaceholder }} />
          )}
          {filters.map((f) => (
            <TextField key={f.key} select size="small" variant="outlined" label={f.label} value={picked[f.key] || ""} style={{ flex: "0 1 180px", minWidth: 140 }}
              onChange={(e) => { const v = e.target.value; setPicked((p) => ({ ...p, [f.key]: v })); }}>
              <MenuItem value="">Todos</MenuItem>
              {f.options.map((o) => (<MenuItem key={String(o.value)} value={o.value}>{o.label}</MenuItem>))}
            </TextField>
          ))}
          <Typography variant="body2" color="textSecondary" style={{ whiteSpace: "nowrap" }}>{shown.length === rows.length ? `${rows.length} no total` : `${shown.length} de ${rows.length}`}</Typography>
        </div>
      )}
      <Paper className={classes.mainPaper} variant="outlined">
        {!loading && rows.length > 0 && shown.length === 0 && (
          <EmptyState title="Nada encontrado com essa busca ou filtro."
            action={<Button variant="outlined" color="primary" onClick={() => { setQuery(""); setPicked({}); }}>Limpar busca e filtros</Button>} />
        )}
        {loading && rows.length === 0 ? (
          <div className={classes.skeletons} aria-busy="true" aria-label="Carregando">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={44} />)}
          </div>
        ) : failed && rows.length === 0 ? (
          <ErrorState onRetry={() => { setLoading(true); load(); }} />
        ) : rows.length === 0 ? (
          <EmptyState title={emptyText}
            action={<Button variant="contained" color="primary" onClick={openNew}>{addLabel}</Button>} />
        ) : (
          <ResponsiveTable>
            <TableHead>
              <TableRow>
                {columns.map((c) => (
                  <TableCell key={c.header} align={c.align || "left"}>
                    {c.header}
                  </TableCell>
                ))}
                <TableCell align="right" style={{ width: 1, whiteSpace: "nowrap" }}>Ações</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((row) => (
                <TableRow key={row.id}>
                  {columns.map((c) => (
                    <TableCell key={c.header} align={c.align || "left"} data-label={c.header}>
                      {c.render ? c.render(row) : row[c.field]}
                    </TableCell>
                  ))}
                  <TableCell align="right" style={{ width: 1, whiteSpace: "nowrap" }}>
                    {/* every action the same: a button with a hint, same size, in one line */}
                    <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 2, flexWrap: "nowrap" }}>
                      {rowActions && rowActions(row, load)}
                      {canEdit(row) && (
                        <IconAction title="Editar" onClick={() => openEdit(row)}>
                          <Edit />
                        </IconAction>
                      )}
                      {canDelete(row) && (
                        <IconAction title="Excluir" onClick={() => setDeleting(row)}>
                          <DeleteOutline />
                        </IconAction>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ResponsiveTable>
        )}
      </Paper>
    </Wrapper>
  );
};

export default CrudPage;
