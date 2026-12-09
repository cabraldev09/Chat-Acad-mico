import React, { useState } from "react";
import { Button, makeStyles } from "@material-ui/core";

import { SectionCard } from "../../components/ui";

// The pieces every section of Configurações is made of, so all of them look the same: a card (the SectionCard of the kit) with a title and one line that says
// what it is for, the fields in a grid (two columns on a computer, one on a phone) and a save bar that only lights up when
// something changed. Fields that save by themselves (switches, selects) have no bar.
const useStyles = makeStyles((theme) => ({
  fields: { display: "grid", gap: theme.spacing(1.75), gridTemplateColumns: "repeat(2, minmax(0, 1fr))", alignItems: "start", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  bar: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", paddingTop: theme.spacing(0.5) },
  gap: { [theme.breakpoints.down("xs")]: { display: "none" } },
  note: { fontSize: 12.5, color: theme.palette.text.secondary },
  fold: { border: 0, background: "transparent", padding: 0, font: "inherit", fontWeight: 600, fontSize: 14, cursor: "pointer", color: theme.palette.text.primary, display: "flex", gap: 6, alignItems: "center", justifySelf: "start" },
}));

// loading / error / onRetry / empty: the states of the SectionCard
export const SetCard = ({ title, sub, children, right, ...states }) => (
  <SectionCard title={title} description={sub} action={right} {...states}>{children}</SectionCard>
);

export const Fields = ({ children, style }) => {
  const c = useStyles();
  return <div className={c.fields} style={style}>{children}</div>;
};

// an empty cell that keeps the next field on its own row on a computer (nothing on a phone)
export const Gap = () => <span className={useStyles().gap} aria-hidden="true" />;

// "Salvar" is lit only with a change; "Descartar" brings back what is saved
export const SaveBar = ({ dirty, busy, onSave, onDiscard, label = "Salvar", note, children }) => {
  const c = useStyles();
  return (
    <div className={c.bar}>
      <Button variant="contained" color="primary" disabled={!dirty || busy} onClick={onSave}>{busy ? "Salvando..." : label}</Button>
      {dirty && onDiscard && <Button disabled={busy} onClick={onDiscard}>Descartar</Button>}
      {children}
      {note && <span className={c.note}>{note}</span>}
      {!dirty && !note && <span className={c.note}>Tudo salvo.</span>}
    </div>
  );
};

// what is rarely changed stays folded
export const Fold = ({ label, children, defaultOpen = false }) => {
  const c = useStyles();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <button type="button" className={c.fold} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span aria-hidden="true">{open ? "▾" : "▸"}</span> {label}
      </button>
      {open && children}
    </div>
  );
};
