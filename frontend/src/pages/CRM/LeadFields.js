import React from "react";
import { TextField, MenuItem, Chip, makeStyles } from "@material-ui/core";
import { CpfField, PhoneField, EmailField, NameField, CityField } from "../../components/MaskedFields";
import { CustomFieldInput } from "./CustomFields";

const useStyles = makeStyles((theme) => ({
  section: { marginBottom: theme.spacing(2.5) },
  head: { fontSize: 12.5, fontWeight: 600, color: theme.palette.text.secondary, margin: theme.spacing(0, 0, 0.5, 0.25) },
  grid: { display: "grid", gap: theme.spacing(1.25), gridTemplateColumns: "1fr 1fr", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr" } },
  full: { gridColumn: "1 / -1" },
  chips: { display: "flex", flexWrap: "wrap", gap: 6 },
}));

export const termLabel = (t) => {
  const m = String(t).match(/^(\d{4})\/([12])$/);
  return m ? `${m[2]}º semestre de ${m[1]}` : t;
};

const Select = ({ label, value, onChange, items, allowEmpty = true, className, ...rest }) => (
  <TextField select fullWidth variant="outlined" margin="dense" label={label} className={className}
    value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} {...rest}>
    {items.map((i) => (
      <MenuItem key={i.value} value={i.value}>{i.label}</MenuItem>
    ))}
  </TextField>
);

const LeadFields = ({ lead, onChange, options, courses, users, tags }) => {
  const classes = useStyles();
  const set = (k) => (v) => onChange({ ...lead, [k]: v });
  const text = (k, label, extra = {}) => (
    <TextField fullWidth variant="outlined" margin="dense" label={label} value={lead[k] ?? ""}
      onChange={(e) => set(k)(e.target.value)} {...extra} />
  );
  const list = (arr = []) => arr.map((v) => ({ value: v, label: v }));
  const tagIds = lead.tagIds || (lead.tags || []).map((t) => t.id);

  const course = courses.find((c) => c.id === lead.courseId);
  const needsSemester = (options.admissionNeedsSemester || []).includes(lead.admissionType);
  const maxSemester = (course && course.semesters) || 12;

  // intake periods: the administrator's list, plus whatever this lead already has
  // the periods offered by the CRM and those of the polo goals in force (a late enrollment of the previous semester)
  const terms = [...new Set([...(options.goalTerms || []), ...(options.entryTerms || []), ...(lead.entryTerm ? [lead.entryTerm] : [])])].sort();

  return (
    <div>
      <div className={classes.section}>
        <div className={classes.head}>Contato</div>
        <div className={classes.grid}>
          <div className={classes.full}>
            <NameField id="lead-name" fullWidth variant="outlined" margin="dense" label="Nome completo" required autoFocus={!lead.id}
              value={lead.name ?? ""} onChange={set("name")} />
          </div>
          <PhoneField id="lead-phone" fullWidth variant="outlined" margin="dense" label="WhatsApp / telefone" value={lead.phone ?? ""} onChange={set("phone")} />
          <EmailField id="lead-email" fullWidth variant="outlined" margin="dense" label="E-mail" value={lead.email ?? ""} onChange={set("email")} />
          <CpfField id="lead-cpf" fullWidth variant="outlined" margin="dense" label="CPF" value={lead.cpf ?? ""} onChange={set("cpf")}
            helperText="Necessário para gerar a cobrança da taxa de matrícula" />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 72px", gap: 8 }}>
            <CityField id="lead-city" fullWidth variant="outlined" margin="dense" label="Cidade" value={lead.city ?? ""} onChange={set("city")} />
            <TextField fullWidth variant="outlined" margin="dense" label="UF" value={lead.state ?? ""}
              onChange={(e) => set("state")(e.target.value.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 2))} inputProps={{ maxLength: 2 }} />
          </div>
        </div>
      </div>

      <div className={classes.section}>
        <div className={classes.head}>Interesse e ingresso</div>
        <div className={classes.grid}>
          <Select className={classes.full} label="Curso de interesse" value={lead.courseId} onChange={set("courseId")}
            items={courses.filter((c) => c.active || c.id === lead.courseId).map((c) => ({
              value: c.id, label: `${c.name}${c.modality ? ` · ${c.modality}` : ""}`,
            }))} />
          <Select label="Forma de ingresso" value={lead.admissionType} onChange={(v) => onChange({ ...lead, admissionType: v, entrySemester: (options.admissionNeedsSemester || []).includes(v) ? lead.entrySemester || 1 : 1 })}
            items={list(options.admissionTypes)} />
          <Select label="Período de ingresso" value={lead.entryTerm || options.defaultEntryTerm} onChange={set("entryTerm")} allowEmpty={false}
            items={terms.map((t) => ({ value: t, label: termLabel(t) }))} />
          {needsSemester && (
            <>
              <Select label="Ingressa no semestre" allowEmpty={false}
                value={lead.entrySemester || 1} onChange={(v) => set("entrySemester")(Number(v))}
                items={Array.from({ length: maxSemester }, (_, i) => ({ value: i + 1, label: `${i + 1}º semestre${i === 0 ? " (início do curso)" : ""}` }))} />
              <Select label="Semestres de adaptação" allowEmpty={false}
                value={lead.extraSemesters || 0} onChange={(v) => set("extraSemesters")(Number(v))}
                items={Array.from({ length: 7 }, (_, i) => ({ value: i, label: i === 0 ? "Nenhum" : `+${i} semestre${i > 1 ? "s" : ""}` }))} />
              <div className={classes.full} style={{ fontSize: 12.5, opacity: 0.75, marginTop: -4 }}>
                A proposta projeta os semestres que ainda faltam no currículo mais os de adaptação, mesmo que passem da duração normal do curso.
              </div>
            </>
          )}
          <Select label="Momento de decisão" value={lead.decisionTimeline} onChange={set("decisionTimeline")} items={list(options.decisionTimelines)} />
          <Select label="Objetivo com o curso" value={lead.motivation} onChange={set("motivation")} items={list(options.motivations)} />
          <Select label="Escolaridade" value={lead.educationLevel} onChange={set("educationLevel")} items={list(options.educationLevels)} />
          <Select label="Tipo de curso" value={lead.courseLevel} onChange={set("courseLevel")} items={list(options.courseLevels)} />
          {lead.admissionType === "ENEM" && text("enemScore", "Nota do ENEM", { type: "number" })}
        </div>
      </div>

      {(options.leadFields || []).length > 0 && (() => {
        // the fields the management added, by group (no group = "Mais informações")
        const groups = [];
        (options.leadFields || []).forEach((d) => {
          const name = d.group || "Mais informações";
          const g = groups.find((x) => x.name === name);
          if (g) g.defs.push(d); else groups.push({ name, defs: [d] });
        });
        const values = lead.customFields || {};
        return groups.map((g) => (
          <div key={g.name} className={classes.section}>
            <div className={classes.head}>{g.name}</div>
            <div className={classes.grid}>
              {g.defs.map((d) => (
                <div key={d.code} className={d.type === "text" || d.type === "multi" ? classes.full : undefined}>
                  <CustomFieldInput def={d} value={values[d.code]} onChange={(v) => onChange({ ...lead, customFields: { ...values, [d.code]: v } })} />
                </div>
              ))}
            </div>
          </div>
        ));
      })()}

      <div className={classes.section}>
        <div className={classes.head}>Origem e responsável</div>
        <div className={classes.grid}>
          <Select label="Origem" value={lead.source} onChange={set("source")} allowEmpty={false} items={list([...new Set([...(options.sources || []), ...(lead.source ? [lead.source] : [])])])} />
          <Select label="Responsável" value={lead.ownerId} onChange={set("ownerId")} items={users.map((u) => ({ value: u.id, label: u.name }))} />
          {tags.length > 0 && (
            <div className={classes.full}>
              <div className={classes.chips}>
                {tags.map((t) => {
                  const on = tagIds.includes(t.id);
                  return (
                    <Chip key={t.id} size="small" label={t.name} clickable
                      onClick={() => set("tagIds")(on ? tagIds.filter((x) => x !== t.id) : [...tagIds, t.id])}
                      style={{ background: on ? t.color : "transparent", color: on ? "#fff" : undefined, border: `1px solid ${t.color}` }} />
                  );
                })}
              </div>
            </div>
          )}
          <div className={classes.full}>{text("notes", "Observações", { multiline: true, rows: 3 })}</div>
        </div>
      </div>
    </div>
  );
};

export default LeadFields;
