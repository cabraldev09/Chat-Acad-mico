import React, { useEffect, useMemo, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, makeStyles, useMediaQuery, useTheme } from "@material-ui/core";
import { toast } from "react-toastify";
import { format, parseISO } from "date-fns";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// Joining duplicated leads: the person picks the lead that stays and, for each field where the leads disagree, which value stays.
// Everything of the others (conversations, tasks, proposals, payments, documents, history) goes to the one that stays.
const useStyles = makeStyles(() => ({
  block: { display: "grid", gap: 6, padding: "10px 0", borderTop: "1px solid var(--line, rgba(148,163,184,.35))", "&:first-of-type": { borderTop: 0 } },
  label: { fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--text-2, #64748b)" },
  options: { display: "flex", gap: 6, flexWrap: "wrap" },
  option: {
    display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: 2, minHeight: 44, maxWidth: "100%", boxSizing: "border-box", padding: "6px 10px",
    borderRadius: 10, border: "1px solid var(--line-strong, rgba(148,163,184,.5))", background: "transparent", color: "inherit", font: "inherit", fontSize: 13.5, cursor: "pointer", textAlign: "left",
  },
  optionOn: { borderColor: "var(--accent, #0b4279)", boxShadow: "inset 0 0 0 1px var(--accent, #0b4279)", background: "rgba(11,66,121,.06)" },
  value: { fontWeight: 600, overflowWrap: "anywhere" },
  from: { fontSize: 11.5, color: "var(--text-2, #64748b)" },
  note: { fontSize: 13, color: "var(--text-2, #64748b)", margin: "4px 0 8px" },
}));

// the same shape for a card from /leads/duplicates and a whole lead from /leads/:id
export const toCard = (l) => ({
  id: l.id, name: l.name, phone: l.phone || null, email: l.email || null, hasCpf: l.hasCpf !== undefined ? l.hasCpf : !!l.cpf,
  city: l.city || null, state: l.state || null, courseId: l.courseId || null, course: l.course ? (l.course.name || l.course) : null,
  ownerId: l.ownerId || null, owner: l.owner ? (l.owner.name || l.owner) : null, stageId: l.stageId, stage: l.stage || null, poloId: l.poloId || null,
  source: l.source || null, modality: l.modality || null, shift: l.shift || null, entryTerm: l.entryTerm || null, createdAt: l.createdAt, enrolledAt: l.enrolledAt || null,
});

// field, label, how the value reads and what says two values are the same
const FIELDS = [
  ["name", "Nome", (c) => c.name],
  ["phone", "Telefone", (c) => c.phone],
  ["email", "E-mail", (c) => c.email],
  ["cpf", "CPF", (c) => (c.hasCpf ? "CPF informado" : null)],
  ["courseId", "Curso", (c) => c.course],
  ["stageId", "Etapa", (c) => (c.stage ? c.stage.name : null)],
  ["ownerId", "Responsável", (c) => c.owner],
  ["city", "Cidade", (c) => [c.city, c.state].filter(Boolean).join(" / ") || null],
  ["source", "Origem", (c) => c.source],
  ["modality", "Formato", (c) => c.modality],
  ["shift", "Turno", (c) => c.shift],
  ["entryTerm", "Ingresso", (c) => c.entryTerm],
];
const keyOf = (field, c) => (field === "cpf" ? null : field === "city" ? [c.city, c.state].join("|") : c[field]);

// the lead that stays by default: the enrolled one, else the oldest
const firstKeep = (cards) => (cards.find((c) => c.enrolledAt) || [...cards].sort((a, b) => a.id - b.id)[0] || {}).id;

const MergeDialog = ({ open, leads, onClose, onDone }) => {
  const classes = useStyles();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("xs"));
  const cards = useMemo(() => (leads || []).map(toCard), [leads]);
  const [keep, setKeep] = useState(null);
  const [choices, setChoices] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setKeep(firstKeep(cards)); setChoices({}); } }, [open, cards]);
  const enrolled = cards.filter((c) => c.enrolledAt);
  // every field with a value goes in the choice (a lead that stays without e-mail takes the e-mail of the other); only the fields where
  // the leads disagree are asked. The default is the lead that stays, or the first one that has a value
  const fields = FIELDS.map(([field, label, show]) => {
    const options = cards.filter((c) => show(c));
    if (!options.length) return null;
    const distinct = field === "cpf" ? options.length : new Set(options.map((c) => keyOf(field, c))).size;
    return { field, label, show, options, ask: distinct > 1 };
  }).filter(Boolean);
  const asked = fields.filter((q) => q.ask);
  const chosenFor = (q) => {
    const picked = choices[q.field];
    if (picked && q.options.some((c) => c.id === picked)) return picked;
    const k = q.options.find((c) => c.id === keep);
    return (k || q.options[0]).id;
  };
  const save = async () => {
    setSaving(true);
    try {
      const body = { keepId: keep, ids: cards.map((c) => c.id).filter((id) => id !== keep), choices: Object.fromEntries(fields.map((q) => [q.field, chosenFor(q)])) };
      const { data } = await api.post("/leads/merge", body);
      toast.success(`${cards.length} leads juntados em ${data.name}.`, { autoClose: 3500 });
      if (onDone) onDone(data);
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  const two = enrolled.length > 1;
  return (
    <Dialog open={!!open} onClose={saving ? undefined : onClose} fullWidth maxWidth="md" fullScreen={phone} aria-labelledby="merge-title">
      <DialogTitle id="merge-title">Juntar {cards.length} leads</DialogTitle>
      <DialogContent dividers>
        {two ? <p className={classes.note}>Dois desses leads já estão matriculados. Matrículas não são juntadas.</p> : (
          <>
            <p className={classes.note}>Conversas, tarefas, propostas, pagamentos, documentos e o histórico de todos passam para o lead que fica. Os outros deixam de existir.</p>
            <div className={classes.block}>
              <span className={classes.label}>Lead que fica</span>
              <div className={classes.options} role="radiogroup" aria-label="Lead que fica">
                {cards.map((c) => {
                  const locked = enrolled.length === 1 && !c.enrolledAt;
                  return (
                    <button key={c.id} type="button" role="radio" aria-checked={keep === c.id} disabled={locked} className={`${classes.option} ${keep === c.id ? classes.optionOn : ""}`} onClick={() => setKeep(c.id)} style={locked ? { opacity: 0.5, cursor: "not-allowed" } : undefined}>
                      <span className={classes.value}>{c.name}</span>
                      <span className={classes.from}>#{c.id} · chegou {c.createdAt ? format(parseISO(c.createdAt), "dd/MM/yyyy") : ""}{c.enrolledAt ? " · matriculado" : ""}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {asked.length === 0 && <p className={classes.note}>Os dados são iguais: nada para escolher.</p>}
            {asked.map((q) => (
              <div key={q.field} className={classes.block}>
                <span className={classes.label}>{q.label}</span>
                <div className={classes.options} role="radiogroup" aria-label={q.label}>
                  {q.options.map((c) => {
                    const on = chosenFor(q) === c.id;
                    return (
                      <button key={c.id} type="button" role="radio" aria-checked={on} className={`${classes.option} ${on ? classes.optionOn : ""}`} onClick={() => setChoices((cur) => ({ ...cur, [q.field]: c.id }))}>
                        <span className={classes.value}>{q.show(c)}</span>
                        <span className={classes.from}>de {c.name.split(" ")[0]} (#{c.id})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button color="primary" variant="contained" disableElevation onClick={save} disabled={saving || two || !keep}>{saving ? "Juntando..." : "Juntar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default MergeDialog;
