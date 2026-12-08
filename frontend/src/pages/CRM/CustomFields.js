import React from "react";
import { TextField, MenuItem } from "@material-ui/core";

import api from "../../services/api";
import { formDialog } from "../../components/ConfirmDialog";
import { CurrencyField } from "../../components/MaskedFields";

// The fields the management added to the lead (CRM > Configurações > Campos e listas): one input per type, the values kept by the
// field's code. A field may be required to enter a stage: the move asks for it first (askRequiredFields).

export const FIELD_TYPE_LABEL = {
  text: "Texto", number: "Número", date: "Data", select: "Lista (uma opção)", multi: "Lista (várias opções)",
  bool: "Sim ou não", phone: "Telefone", url: "Link", currency: "Moeda (R$)",
};

// the tasks a stage requires before a lead enters it (CRM > Configurações > Etapas): none, any task, or some types
export const TASK_TYPE_OPTIONS = [
  ["ligar", "Ligação"], ["whatsapp", "WhatsApp"], ["email", "E-mail"], ["visita", "Visita"],
  ["proposta", "Proposta"], ["documentos", "Documentos"], ["matricula", "Matrícula"], ["outro", "Outro"],
];
export const requiredTasksText = (types) => {
  const list = Array.isArray(types) ? types : [];
  if (!list.length) return "";
  if (list.includes("any")) return "Qualquer tarefa";
  return list.map((t) => (TASK_TYPE_OPTIONS.find(([k]) => k === t) || [t, t])[1]).join(", ");
};
export const RequiredTasksField = ({ value, onChange }) => {
  const list = Array.isArray(value) ? value : [];
  const change = (e) => {
    const next = e.target.value;
    // "qualquer tarefa" alone, or the types (choosing a type takes "qualquer tarefa" out)
    if (next.includes("any") && !list.includes("any")) onChange(["any"]);
    else onChange(next.filter((v) => v !== "any"));
  };
  return (
    <TextField select fullWidth variant="outlined" margin="dense" id="stage-required-tasks" label="Exigir tarefa concluída antes de entrar"
      value={list} onChange={change} InputLabelProps={{ shrink: true }}
      helperText="O lead só entra nesta etapa, movido por uma pessoa, depois de concluir a tarefa. Vazio: não exige."
      SelectProps={{ multiple: true, displayEmpty: true, renderValue: (sel) => (sel.length ? requiredTasksText(sel) : <span style={{ opacity: 0.6 }}>Não exige</span>) }}>
      <MenuItem value="any">Qualquer tarefa</MenuItem>
      {TASK_TYPE_OPTIONS.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
    </TextField>
  );
};

const empty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

export const CustomFieldInput = ({ def, value, onChange, required = false, autoFocus = false, idPrefix = "cf" }) => {
  const common = { id: `${idPrefix}-${def.code}`, fullWidth: true, variant: "outlined", margin: "dense", label: def.name, required, autoFocus };
  const change = (e) => { const v = e.target.value; onChange(v); };
  switch (def.type) {
    case "select":
      return (
        <TextField select {...common} value={value ?? ""} onChange={change}>
          <MenuItem value=""><em>Sem resposta</em></MenuItem>
          {(def.options || []).map((o) => <MenuItem key={o} value={o}>{o}</MenuItem>)}
        </TextField>
      );
    case "multi":
      return (
        <TextField select {...common} value={Array.isArray(value) ? value : []} onChange={change}
          SelectProps={{ multiple: true, renderValue: (v) => v.join(", ") }}>
          {(def.options || []).map((o) => <MenuItem key={o} value={o}>{o}</MenuItem>)}
        </TextField>
      );
    case "bool":
      return (
        <TextField select {...common} value={value === true ? "sim" : value === false ? "nao" : ""} onChange={(e) => { const v = e.target.value; onChange(v === "" ? "" : v === "sim"); }}>
          <MenuItem value=""><em>Sem resposta</em></MenuItem>
          <MenuItem value="sim">Sim</MenuItem>
          <MenuItem value="nao">Não</MenuItem>
        </TextField>
      );
    case "date":
      return <TextField {...common} type="date" InputLabelProps={{ shrink: true }} value={value ?? ""} onChange={change} />;
    case "number":
      return <TextField {...common} type="number" value={value ?? ""} onChange={change} />;
    case "currency":
      return <CurrencyField {...common} value={value === "" || value === undefined ? null : value} onChange={(n) => onChange(n === null ? "" : n)} />;
    case "phone":
      return <TextField {...common} type="tel" inputMode="tel" value={value ?? ""} onChange={change} placeholder="(11) 91234-5678" />;
    case "url":
      return <TextField {...common} type="url" value={value ?? ""} onChange={change} placeholder="https://" />;
    default:
      return <TextField {...common} value={value ?? ""} onChange={change} inputProps={{ maxLength: 500 }} />;
  }
};

// what goes to the server: every field shown, the empty ones as "" (so a cleared field is removed)
export const customFieldsPayload = (defs, values) => Object.fromEntries((defs || []).map((d) => [d.code, empty((values || {})[d.code]) ? "" : values[d.code]]));

// the move was refused for missing fields: ask for them, save, and say whether the move may be tried again
export const askRequiredFields = async (leadId, error, defs, stageName) => {
  const missing = ((error && error.data && error.data.fields) || []).map((f) => (defs || []).find((d) => d.code === f.code) || { ...f, type: "text" });
  if (!missing.length) return false;
  const values = await formDialog({
    title: stageName ? `Para mover para “${stageName}”` : "Campos obrigatórios",
    message: missing.length === 1 ? "Esta etapa pede um campo preenchido." : `Esta etapa pede ${missing.length} campos preenchidos.`,
    confirmText: "Salvar e mover",
    initial: {},
    valid: (v) => missing.every((d) => !empty((v || {})[d.code])),
    render: (v, setV) => (
      <div style={{ display: "grid", gap: 4 }}>
        {missing.map((d, i) => (
          <CustomFieldInput key={d.code} idPrefix="cf-req" def={d} required autoFocus={i === 0} value={(v || {})[d.code]} onChange={(x) => setV({ ...(v || {}), [d.code]: x })} />
        ))}
      </div>
    ),
  });
  if (!values) return false;
  await api.put(`/leads/${leadId}`, { customFields: values });
  return true;
};
