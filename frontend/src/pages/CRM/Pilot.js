import React, { useCallback, useEffect, useState } from "react";
import { Button, FormControlLabel, MenuItem, Switch, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { SetCard } from "../SettingsHub/ui";

// Onda 4, item 5: "Retorno automático". The management writes the steps; only the administration turns it on, because it writes to
// real leads. Outside the 24 hours of the official API only an approved template goes out.
const MAX_STEPS = 5;
const VAR_LABEL = { primeiro_nome: "Primeiro nome", nome: "Nome completo", curso: "Curso", polo: "Polo", consultor: "Consultor", numero: "Número" };

const Pilot = () => {
  const [st, setSt] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stages, setStages] = useState([]);
  const [numbers, setNumbers] = useState([]);
  const [whatsappId, setWhatsappId] = useState("");
  const [templates, setTemplates] = useState(null);
  const [variables, setVariables] = useState([]);

  const load = useCallback(() => {
    setFailed(false);
    api.get("/crm/pilot").then(({ data }) => { setSt(data); setCfg(data.config); }).catch(() => setFailed(true));
    api.get("/lead-stages").then(({ data }) => setStages((Array.isArray(data) ? data : data.stages || []).filter((s) => s.type === "open"))).catch(() => undefined);
    api.get("/whatsapp").then(({ data }) => setNumbers((Array.isArray(data) ? data : []).filter((w) => w.channel === "whatsapp_cloud"))).catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setTemplates(null);
    if (!whatsappId) return;
    api.get("/campaigns/templates", { params: { whatsappId } })
      .then(({ data }) => { setTemplates(data.templates || []); setVariables(data.variables || []); })
      .catch((err) => { setTemplates([]); toastError(err); });
  }, [whatsappId]);

  const put = async (patch) => {
    setSaving(true);
    try {
      const { data } = await api.put("/crm/pilot", patch);
      setSt(data);
      setCfg(data.config);
      if (patch.enabled === true) toast.success("Retorno automático ligado. Ele começa na próxima rodada, dentro do horário comercial.");
      else if (patch.enabled === false) toast.success("Retorno automático desligado. Os retornos em andamento pararam.");
      else toast.success("Retorno automático salvo.");
    } catch (err) {
      toastError(err);
    }
    setSaving(false);
  };

  if (failed) return <SetCard title="Retorno automático"><Button variant="outlined" onClick={load} style={{ justifySelf: "start" }}>Tentar de novo</Button></SetCard>;
  if (!st || !cfg) return <SetCard title="Retorno automático"><Typography variant="body2" color="textSecondary">Carregando…</Typography></SetCard>;

  const setStep = (i, patch) => setCfg({ ...cfg, steps: cfg.steps.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const pickTemplate = (i, name) => {
    const tpl = (templates || []).find((t) => t.name === name);
    setStep(i, { template: tpl ? { name: tpl.name, language: tpl.language, body: tpl.body, keys: Array.from({ length: tpl.params || 0 }, (_, k) => (k === 0 ? "primeiro_nome" : "consultor")) } : null });
  };
  const setKey = (i, k, value) => {
    const tpl = cfg.steps[i].template;
    setStep(i, { template: { ...tpl, keys: tpl.keys.map((x, j) => (j === k ? value : x)) } });
  };
  const s = st.status || {};

  return (
    <SetCard title="Retorno automático" sub="Quando o lead para de responder, o sistema manda até 5 mensagens em dias úteis, no horário em que ele costuma responder e dentro do horário comercial. Para sozinho quando o lead responde, quando alguém escreve na conversa ou quando o lead é ganho ou perdido. No fim, o consultor recebe uma tarefa com o resumo.">
      <FormControlLabel style={{ margin: 0 }} disabled={!st.canEnable || saving}
        control={<Switch color="primary" checked={!!cfg.enabled} onChange={(e) => put({ ...cfg, enabled: e.target.checked })} />}
        label={cfg.enabled ? "Ligado: manda mensagens aos leads" : "Desligado"} />
      {!st.canEnable && <Typography variant="body2" color="textSecondary">Só a administração liga ou desliga, porque o retorno manda mensagens a leads de verdade.</Typography>}
      <Typography variant="body2" color="textSecondary">
        Últimos 30 dias: {s.active || 0} em andamento, {s.replied || 0} responderam, {s.done || 0} terminaram sem resposta, {s.stopped || 0} pararam.
      </Typography>

      <TextField select size="small" variant="outlined" label="Etapas em que vale" InputLabelProps={{ shrink: true }} SelectProps={{ multiple: true, displayEmpty: true, renderValue: (ids) => (ids.length ? stages.filter((x) => ids.includes(x.id)).map((x) => x.name).join(", ") : "Todas as etapas abertas") }}
        value={cfg.stageIds} onChange={(e) => setCfg({ ...cfg, stageIds: e.target.value })} helperText="Vazio: todas as etapas abertas. Só leads com consultor responsável entram.">
        {stages.map((x) => <MenuItem key={x.id} value={x.id}>{x.name}</MenuItem>)}
      </TextField>

      <Typography variant="body2" color="textSecondary">
        Use {"{{nome}}"} para o primeiro nome. Sem emojis, uma pergunta por mensagem, sem valores ou bolsas. Fora das 24 horas do número oficial só vai um modelo aprovado pela Meta; um passo sem modelo encerra o retorno ali e passa ao consultor.
      </Typography>
      {numbers.length > 0 && (
        <TextField select size="small" variant="outlined" label="Número oficial para escolher os modelos" value={whatsappId} onChange={(e) => setWhatsappId(e.target.value)}>
          <MenuItem value="">Não usar modelos</MenuItem>
          {numbers.map((w) => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
        </TextField>
      )}

      {cfg.steps.map((step, i) => (
        <div key={i} style={{ display: "grid", gap: 8, padding: 12, border: "1px solid var(--line)", borderRadius: 10 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="subtitle2" style={{ flex: 1 }}>Passo {i + 1}</Typography>
            <TextField size="small" variant="outlined" type="number" label={i === 0 ? "Dias úteis sem resposta" : "Dias úteis depois do anterior"} style={{ width: 210 }}
              inputProps={{ min: 1, max: 30 }} value={step.afterDays} onChange={(e) => setStep(i, { afterDays: e.target.value })} />
            <Button size="small" onClick={() => setCfg({ ...cfg, steps: cfg.steps.filter((_, k) => k !== i) })}>Remover</Button>
          </div>
          <TextField size="small" variant="outlined" multiline minRows={2} label="Mensagem (dentro das 24 horas)" inputProps={{ maxLength: 600 }}
            value={step.text} onChange={(e) => setStep(i, { text: e.target.value })} />
          {step.template && <Typography variant="body2" color="textSecondary">Modelo fora das 24 horas: {step.template.name}</Typography>}
          {templates && (
            <TextField select size="small" variant="outlined" label="Modelo aprovado (fora das 24 horas)" value={step.template ? step.template.name : ""} onChange={(e) => pickTemplate(i, e.target.value)}>
              <MenuItem value="">Sem modelo</MenuItem>
              {templates.map((t) => <MenuItem key={`${t.name}-${t.language}`} value={t.name}>{t.name}{t.category ? ` (${t.category === "MARKETING" ? "Marketing" : "Utilidade"})` : ""}</MenuItem>)}
            </TextField>
          )}
          {templates && step.template && step.template.keys.map((k, j) => (
            <TextField key={j} select size="small" variant="outlined" label={`Variável {{${j + 1}}} do modelo`} value={k} onChange={(e) => setKey(i, j, e.target.value)}>
              {(variables.length ? variables : Object.keys(VAR_LABEL)).map((v) => <MenuItem key={v} value={v}>{VAR_LABEL[v] || v}</MenuItem>)}
            </TextField>
          ))}
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {cfg.steps.length < MAX_STEPS && (
          <Button size="small" variant="outlined" onClick={() => setCfg({ ...cfg, steps: [...cfg.steps, { afterDays: 2, text: "", template: null }] })}>Adicionar passo</Button>
        )}
        <TextField size="small" variant="outlined" type="number" label="Dias úteis até passar ao consultor" style={{ width: 240 }} inputProps={{ min: 1, max: 30 }}
          value={cfg.endAfterDays} onChange={(e) => setCfg({ ...cfg, endAfterDays: e.target.value })} />
        <Button size="small" variant="contained" color="primary" disabled={saving} onClick={() => put({ stageIds: cfg.stageIds, steps: cfg.steps, endAfterDays: cfg.endAfterDays })}>Salvar</Button>
      </div>
    </SetCard>
  );
};

export default Pilot;
