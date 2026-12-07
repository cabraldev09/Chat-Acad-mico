import React, { useEffect, useRef, useState } from "react";
import { Button, FormControlLabel, MenuItem, Switch, TextField } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import TimezoneSelect from "../../components/TimezoneSelect";
import BrandLogo from "../../components/BrandLogo";
import { useCompany } from "../../context/Company/CompanyContext";
import { appTz } from "../../utils/appTime";
import { SetCard, Fields, SaveBar } from "./ui";
import BrandLoader from "../../components/BrandLoader";
import { ErrorState } from "../../components/ui";

// Configurações → Empresa (administrator): who runs this installation. The name, the brand and the contacts appear on the screens, the
// e-mails, the proposals and the public pages; the time zone decides every "today". The setup assistant fills the same fields.
const FIELDS = ["name", "legalName", "cnpj", "footer", "color", "colorAccent", "supportEmail", "supportPhone", "socialInstagram", "socialFacebook", "socialLinkedin", "article", "timezone", "mecRules"];
const pick = (d) => Object.fromEntries(FIELDS.map((k) => [k, k === "mecRules" ? !!(d && d.mecRules) : (d && d[k]) || ""]));

const Swatch = ({ label, value, onChange }) => (
  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
    <input type="color" aria-label={label} value={value || "#0b4279"} onChange={(e) => onChange(e.target.value)} style={{ width: 44, height: 40, border: 0, padding: 0, background: "none", cursor: "pointer", flex: "none" }} />
    <TextField variant="outlined" size="small" label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder="#RRGGBB" fullWidth inputProps={{ maxLength: 7 }} helperText="Vazio: as cores do sistema." />
  </div>
);

export const CompanyForm = ({ onSaved, compact = false }) => {
  const { reload } = useCompany();
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef(null);

  const load = () => {
    setFailed(false);
    api.get("/company").then(({ data }) => { setSaved(pick(data)); setForm(pick(data)); }).catch((e) => { toastError(e); setFailed(true); });
  };
  useEffect(load, []);

  if (failed) return <SetCard title="Empresa"><ErrorState compact title="Não foi possível carregar os dados da empresa." onRetry={load} /></SetCard>;
  if (!form) return <SetCard title="Empresa"><BrandLoader size={28} /></SetCard>;

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const text = (k) => (e) => { const v = e.target.value; setForm((f) => ({ ...f, [k]: v })); };
  const dirty = FIELDS.some((k) => form[k] !== saved[k]);
  const save = async () => {
    setBusy(true);
    try {
      const { data } = await api.put("/company", { ...form, timezone: form.timezone || appTz() });
      setSaved(pick(data)); setForm(pick(data));
      await reload();
      toast.success("Dados da empresa salvos.");
      if (onSaved) onSaved(data);
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const upload = async (e) => {
    const chosen = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!chosen) return;
    const body = new FormData();
    body.append("file", chosen);
    setBusy(true);
    try { await api.post("/company/logo", body); await reload(); toast.success("Logo salvo."); } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const removeLogo = async () => {
    setBusy(true);
    try { await api.delete("/company/logo"); await reload(); toast.success("Logo removido."); } catch (err) { toastError(err); } finally { setBusy(false); }
  };

  return (
    <>
      <SetCard title="Dados da empresa" sub="O nome e os dados da sua empresa aparecem nas telas, nos e-mails, nas propostas e nas páginas públicas.">
        <Fields>
          <TextField variant="outlined" size="small" label="Nome da empresa" required value={form.name} onChange={text("name")} inputProps={{ maxLength: 80 }} helperText="Como a empresa aparece para a equipe e para os alunos." />
          <TextField variant="outlined" size="small" label="Razão social" value={form.legalName} onChange={text("legalName")} inputProps={{ maxLength: 120 }} />
          <TextField variant="outlined" size="small" label="CNPJ" value={form.cnpj} onChange={text("cnpj")} inputProps={{ maxLength: 18, inputMode: "numeric" }} placeholder="00.000.000/0000-00" />
          <TextField variant="outlined" size="small" label="Frase de rodapé" value={form.footer} onChange={text("footer")} inputProps={{ maxLength: 120 }} placeholder="Ex.: Educação a distância" />
          <TextField variant="outlined" size="small" label="E-mail de suporte" type="email" value={form.supportEmail} onChange={text("supportEmail")} inputProps={{ maxLength: 120 }} />
          <TextField variant="outlined" size="small" label="Telefone de suporte" value={form.supportPhone} onChange={text("supportPhone")} inputProps={{ maxLength: 20, inputMode: "tel" }} placeholder="Com DDD" />
          <TextField select variant="outlined" size="small" label="Como o nome aparece nos textos" value={form.article} onChange={text("article")} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}
            helperText={`Ex.: “programa de indicação ${form.article === "a" ? "da" : form.article === "o" ? "do" : "de"} ${form.name || "Sua Empresa"}”`}>
            <MenuItem value="a">da {form.name || "Sua Empresa"}</MenuItem>
            <MenuItem value="o">do {form.name || "Sua Empresa"}</MenuItem>
            <MenuItem value="">de {form.name || "Sua Empresa"}</MenuItem>
          </TextField>
          <TimezoneSelect value={form.timezone || appTz()} onChange={set("timezone")} helperText="Todos os horários e o “hoje” dos relatórios seguem este fuso." />
        </Fields>
        {!compact && (
          <FormControlLabel
            control={<Switch color="primary" checked={!!form.mecRules} onChange={(e) => { const checked = e.target.checked; setForm((f) => ({ ...f, mecRules: checked })); }} />}
            label="Regras do MEC e conteúdo educacional pronto (formatos de ensino, catálogo padrão e textos do agente comercial)"
          />
        )}
        {!compact && (
          <Fields>
            <TextField variant="outlined" size="small" label="Instagram" value={form.socialInstagram} onChange={text("socialInstagram")} inputProps={{ maxLength: 200, inputMode: "url" }} placeholder="https://www.instagram.com/sua-conta" helperText="Aparece no rodapé do site público. Vazio: o ícone não aparece." />
            <TextField variant="outlined" size="small" label="Facebook" value={form.socialFacebook} onChange={text("socialFacebook")} inputProps={{ maxLength: 200, inputMode: "url" }} placeholder="https://www.facebook.com/sua-pagina" />
            <TextField variant="outlined" size="small" label="LinkedIn" value={form.socialLinkedin} onChange={text("socialLinkedin")} inputProps={{ maxLength: 200, inputMode: "url" }} placeholder="https://www.linkedin.com/company/sua-empresa" />
          </Fields>
        )}
        {!compact && (
          <Fields>
            <Swatch label="Cor principal" value={form.color} onChange={set("color")} />
            <Swatch label="Cor de destaque" value={form.colorAccent} onChange={set("colorAccent")} />
          </Fields>
        )}
        {/* nothing saved yet (a new installation): no "Tudo salvo." before the first save */}
        <SaveBar dirty={dirty || (compact && !saved.name && !!form.name)} busy={busy} onSave={save} onDiscard={() => setForm(saved)} note={!saved.name && !form.name ? "Preencha os dados e clique em Salvar." : undefined} />
      </SetCard>
      {!compact && (
        <SetCard title="Logo" sub="PNG, JPG ou WebP de até 1 MB, com fundo transparente de preferência. Sem logo, as telas mostram o nome da empresa.">
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ minHeight: 48, display: "flex", alignItems: "center" }}><BrandLogo height={44} /></div>
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={upload} />
            <Button variant="outlined" disabled={busy} onClick={() => file.current && file.current.click()}>Enviar logo</Button>
            <Button disabled={busy} onClick={removeLogo}>Tirar o logo</Button>
          </div>
        </SetCard>
      )}
    </>
  );
};

export default CompanyForm;
