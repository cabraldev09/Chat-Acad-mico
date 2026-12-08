import React, { useState } from "react";
import { InputAdornment, TextField, makeStyles } from "@material-ui/core";
import { Search } from "lucide-react";

export const GROUPS = ["Captação", "Atendimento", "Retomada", "Alunos", "Instagram"];

const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// the models of a group (or all) whose name or description has every word typed, in the order of the groups
export const filterTemplates = (list, group, query) => {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const order = (t) => (GROUPS.indexOf(t.group) === -1 ? GROUPS.length : GROUPS.indexOf(t.group));
  return (Array.isArray(list) ? list : [])
    .filter((t) => !group || t.group === group)
    .filter((t) => words.every((w) => plain(`${t.name} ${t.description}`).includes(w)))
    .map((t, i) => ({ t, i }))
    .sort((a, b) => order(a.t) - order(b.t) || a.i - b.i)
    .map(({ t }) => t);
};

const useStyles = makeStyles((theme) => ({
  chips: { display: "flex", flexWrap: "wrap", gap: 6, margin: "4px 0 8px" },
  chip: { border: theme.border.divider, background: "transparent", color: theme.palette.text.secondary, borderRadius: 999, padding: "4px 12px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", minHeight: 30 },
  chipOn: { background: theme.palette.primary.main, borderColor: theme.palette.primary.main, color: "#fff" },
  list: { display: "grid", gap: 6, maxHeight: 300, overflowY: "auto", overflowX: "hidden", paddingRight: 2 },
  item: { textAlign: "left", width: "100%", border: theme.border.divider, borderRadius: 12, padding: "10px 12px", background: "transparent", color: theme.palette.text.primary, cursor: "pointer", fontFamily: "inherit", "&:hover": { borderColor: theme.palette.primary.main } },
  itemOn: { borderColor: theme.palette.primary.main, background: "rgba(6,147,227,.08)" },
  top: { display: "flex", gap: 8, alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap" },
  group: { fontSize: 11.5, fontWeight: 700, color: theme.palette.primary.main },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary, marginTop: 2, overflowWrap: "anywhere" },
  status: { fontSize: 13, color: theme.palette.text.secondary, padding: "12px 4px" },
}));

// the gallery of the "Novo fluxo" dialog: groups, search and a list to pick one model
const TemplateGallery = ({ templates, failed, value, onChange }) => {
  const classes = useStyles();
  const [group, setGroup] = useState("");
  const [query, setQuery] = useState("");
  if (failed) return <div className={classes.status} role="alert">Não foi possível carregar os modelos. Feche e abra de novo.</div>;
  if (!templates) return <div className={classes.status} role="status">Carregando modelos…</div>;
  const shown = filterTemplates(templates, group, query);
  const groups = GROUPS.filter((g) => templates.some((t) => t.group === g));
  return (
    <div style={{ marginBottom: 12 }}>
      <TextField fullWidth variant="outlined" size="small" placeholder="Buscar modelo" value={query} onChange={(e) => setQuery(e.target.value)} inputProps={{ "aria-label": "Buscar modelo" }}
        InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }} />
      <div className={classes.chips} role="tablist" aria-label="Grupos de modelos">
        {["", ...groups].map((g) => (
          <button key={g || "todos"} type="button" role="tab" aria-selected={group === g} className={`${classes.chip} ${group === g ? classes.chipOn : ""}`} onClick={() => setGroup(g)}>{g || "Todos"}</button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className={classes.status} role="status">Nenhum modelo encontrado.</div>
      ) : (
        <div className={classes.list} role="radiogroup" aria-label="Modelos">
          {shown.map((t) => (
            <button key={t.key} type="button" role="radio" aria-checked={value === t.key} className={`${classes.item} ${value === t.key ? classes.itemOn : ""}`} onClick={() => onChange(t.key)}>
              <div className={classes.top}><b style={{ fontSize: 13.5 }}>{t.name}</b>{t.group && <span className={classes.group}>{t.group}</span>}</div>
              <div className={classes.hint}>{t.description}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default TemplateGallery;
