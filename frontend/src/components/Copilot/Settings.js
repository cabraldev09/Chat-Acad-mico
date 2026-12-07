import React, { useContext, useEffect, useState } from "react";
import { Button, CircularProgress, FormControlLabel, Switch, TextField, MenuItem, Paper, makeStyles, IconButton } from "@material-ui/core";
import { ArrowUp, ArrowDown, Plus, Trash2, Save, Workflow, ShieldCheck } from "lucide-react";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";

const useStyles = makeStyles(theme => ({
  root: { display: "grid", gap: 18, color: theme.palette.text.primary },
  card: { padding: 20, borderRadius: 16, display: "grid", gap: 14 },
  title: { display: "flex", gap: 10, alignItems: "center", fontSize: 16, fontWeight: 700 },
  hint: { fontSize: 13, color: theme.palette.text.secondary, lineHeight: 1.6 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px,1fr))", gap: 14 },
  step: { border: `1px solid ${theme.palette.divider}`, borderRadius: 12, padding: 14, display: "grid", gap: 10 },
  row: { display: "flex", alignItems: "flex-start", gap: 8, flexWrap: "wrap" },
  number: { width: 28, height: 28, borderRadius: 9, background: theme.palette.action.selected, display: "grid", placeItems: "center", fontWeight: 700, color: theme.palette.primary.main },
  footer: { display: "flex", gap: 12, justifyContent: "flex-end", position: "sticky", bottom: 0, background: theme.palette.background.paper, padding: "12px 0", zIndex: 1 }
}));

export default function CopilotSettings({ processOnly = false, onSaved }) {
  const c = useStyles();
  // the copilot's process and limits are the same for every polo: only the administrator changes them (the coordination reads)
  const { user } = useContext(AuthContext);
  const canSave = isStrictAdmin(user);
  const [config, setConfig] = useState(null);
  const [agents, setAgents] = useState([]);
  const [connections, setConnections] = useState([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    api.get("/copilot/settings").then(({ data }) => setConfig(data)).catch(e => { setFailed(true); toastError(e); });
  };
  useEffect(() => {
    load();
    if (!processOnly) {
      api.get("/ai-agents").then(({ data }) => setAgents(Array.isArray(data) ? data : data.agents || [])).catch(toastError);
      api.get("/whatsapp").then(({ data }) => setConnections(Array.isArray(data) ? data : data.whatsapps || [])).catch(toastError);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processOnly]);
  if (!config) return failed ? <Button onClick={load}>Tentar carregar novamente</Button> : <CircularProgress size={24} aria-label="Carregando configuração do copiloto" />;
  const set = (key, value) => setConfig(v => ({ ...v, [key]: value }));
  const updateStep = (index, key, value) => set("steps", config.steps.map((s, i) => i === index ? { ...s, [key]: value } : s));
  const move = (index, delta) => {
    const steps = [...config.steps];
    [steps[index], steps[index + delta]] = [steps[index + delta], steps[index]];
    set("steps", steps);
  };
  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.put("/copilot/settings", config);
      setConfig(data);
      toast.success("Processo e controles do copiloto salvos.");
      window.dispatchEvent(new CustomEvent("copilotRefresh"));
      if (onSaved) onSaved();
    } catch (e) { toastError(e); }
    setSaving(false);
  };
  const limit = (key, label) => <TextField key={key} variant="outlined" size="small" type="number" label={label} value={config[key]} onChange={e => set(key, e.target.value === "" ? "" : Number(e.target.value))} inputProps={{ min: 0, max: 100000, step: 1 }} helperText="0 = sem limite. Resumos e sugestões contam juntos" />;
  return <div className={c.root}>
    {processOnly && <Button href="/configuracoes?secao=copiloto" style={{ justifySelf: "start" }}>Ativação, conexões e limites de uso</Button>}
    {!processOnly && <>
      {config.watch && <Paper variant="outlined" className={c.card}>
        <div className={c.title}><ShieldCheck size={20} /> Acompanhamento automático do CRM</div>
        <FormControlLabel control={<Switch checked={!!config.watch.enabled} onChange={e => set("watch", { ...config.watch, enabled: e.target.checked })} color="primary" />} label="Acompanhar as conversas dos consultores e atualizar o CRM sozinho" />
        <div className={c.hint}>Depois que a conversa para por um minuto e meio, o sistema lê o que já aconteceu e move o lead para a frente no funil (nunca para trás, nunca para Matriculado ou Perdido), registrando o motivo no histórico do lead. Sem custo.</div>
        <FormControlLabel control={<Switch checked={!!config.watch.useAi} disabled={!config.watch.enabled} onChange={e => set("watch", { ...config.watch, useAi: e.target.checked })} color="primary" />} label="Usar a IA (custo baixo) para registrar a situação do lead e o próximo passo" />
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <TextField variant="outlined" size="small" type="number" label="Análises por dia" value={config.watch.dailyLimit} disabled={!config.watch.enabled || !config.watch.useAi} onChange={e => set("watch", { ...config.watch, dailyLimit: Number(e.target.value) })} inputProps={{ min: 0, max: 5000 }} helperText={`Usadas hoje: ${config.watch.usedToday || 0}. 0 = sem limite.`} />
          <TextField variant="outlined" size="small" type="number" label="A cada quantas mensagens" value={config.watch.everyMessages} disabled={!config.watch.enabled || !config.watch.useAi} onChange={e => set("watch", { ...config.watch, everyMessages: Number(e.target.value) })} inputProps={{ min: 3, max: 50 }} helperText="Uma análise curta (cerca de 20 mensagens) por vez." />
        </div>
      </Paper>}
      <Paper variant="outlined" className={c.card}>
        <div className={c.title}><ShieldCheck size={20} /> Disponibilidade e consumo</div>
        <FormControlLabel control={<Switch checked={config.enabled} onChange={e => set("enabled", e.target.checked)} color="primary" />} label="Copiloto disponível em todas as conexões" />
        <div className={c.hint}>Conexões atuais e novas recebem o processo automaticamente. As exceções abaixo permitem desativar conexões específicas. O roteiro e os textos prontos não fazem chamadas à IA.</div>
        <FormControlLabel control={<Switch checked={config.aiEnabled} onChange={e => set("aiEnabled", e.target.checked)} color="primary" />} label="Permitir sugestões e resumos de IA solicitados pelo consultor" />
        <FormControlLabel control={<Switch checked={config.learnStyle !== false} onChange={e => set("learnStyle", e.target.checked)} color="primary" />} label="Aprender com as mensagens de cada consultor" />
        <div className={c.hint}>A sugestão passa a imitar o jeito de escrever de quem pediu: tamanho, tom e como abre e fecha a mensagem. Só entram mensagens curtas que o próprio consultor enviou, sem valores, links ou números, e com nomes e dados pessoais trocados por marcadores. Serve só de estilo; a IA nunca copia fatos delas.</div>
        <TextField select label="Agente e base de conhecimento" variant="outlined" size="small" value={config.agentId || ""} onChange={e => set("agentId", Number(e.target.value) || null)} helperText="Usa as orientações do agente para sugerir textos. Não liga o atendimento automático.">
          <MenuItem value="">Agente da conexão; na ausência, primeiro agente ativo</MenuItem>
          {agents.map(a => <MenuItem key={a.id} value={a.id}>{a.name}{!a.active ? " (atendimento automático desligado)" : ""}</MenuItem>)}
        </TextField>
        <div className={c.grid}>{limit("dailyLimit", "Sugestões por dia — equipe")}{limit("userDailyLimit", "Por consultor / dia")}{limit("connectionDailyLimit", "Por conexão / dia")}</div>
        <div className={c.hint}>Os limites são compartilhados entre abas e reinícios e seguem o fuso do sistema. Tentativas com falha também contam, pois o provedor pode ter processado a chamada. Pedir novamente para a mesma mensagem reutiliza a sugestão. Os limites de tokens do agente e do sistema também se aplicam.</div>
      </Paper>
      <Paper variant="outlined" className={c.card}>
        <div className={c.title}>Conexões</div>
        {connections.map(conn => {
          const rule = config.connections[String(conn.id)];
          const update = patch => set("connections", { ...config.connections, [conn.id]: { enabled: true, dailyLimit: config.connectionDailyLimit, ...rule, ...patch } });
          return <div className={c.row} key={conn.id}>
            <FormControlLabel style={{ flex: "1 1 180px" }} control={<Switch color="primary" checked={!rule || rule.enabled} onChange={e => update({ enabled: e.target.checked })} />} label={conn.name} />
            <TextField label="Sugestões / dia" size="small" variant="outlined" type="number" value={rule ? rule.dailyLimit : config.connectionDailyLimit} onChange={e => update({ dailyLimit: e.target.value === "" ? "" : Number(e.target.value) })} inputProps={{ min: 0, max: 100000 }} style={{ width: 150 }} />
            {rule && <Button size="small" onClick={() => { const next = { ...config.connections }; delete next[conn.id]; set("connections", next); }}>Usar padrão</Button>}
          </div>;
        })}
        {!connections.length && <div className={c.hint}>As novas conexões seguirão automaticamente o padrão definido acima.</div>}
      </Paper>
    </>}
    <Paper variant="outlined" className={c.card}>
      <div className={c.title}><Workflow size={20} /> Processo até a matrícula <span className={c.hint}>· versão {config.version}</span></div>
      <div className={c.hint}>Revise os objetivos, personalize os textos e ordene as etapas. A edição vale para toda a equipe. O progresso já registrado é preservado pelas etapas mantidas. A matrícula é concluída pelo registro real no CRM.</div>
      {config.steps.map((s, i) => <div key={s.key} className={c.step}>
        <div className={c.row}>
          <span className={c.number}>{i + 1}</span><b style={{ flex: 1 }}>{s.label || "Nova etapa"}</b>
          <IconButton size="small" disabled={saving || i === 0 || s.key === "enroll"} onClick={() => move(i, -1)} aria-label={`Mover ${s.label} para cima`}><ArrowUp size={16} /></IconButton>
          <IconButton size="small" disabled={saving || i >= config.steps.length - 2} onClick={() => move(i, 1)} aria-label={`Mover ${s.label} para baixo`}><ArrowDown size={16} /></IconButton>
          <IconButton size="small" disabled={saving || s.key === "enroll" || config.steps.length <= 2} onClick={() => set("steps", config.steps.filter((_, index) => index !== i))} aria-label={`Remover ${s.label}`}><Trash2 size={16} /></IconButton>
        </div>
        <TextField label="Nome da etapa" variant="outlined" size="small" value={s.label} onChange={e => updateStep(i, "label", e.target.value)} inputProps={{ maxLength: 100 }} />
        <TextField label="O que o consultor deve fazer" variant="outlined" size="small" multiline value={s.instruction} onChange={e => updateStep(i, "instruction", e.target.value)} inputProps={{ maxLength: 800 }} />
        <TextField label="Mensagem pronta (opcional)" variant="outlined" size="small" multiline minRows={2} value={s.message} onChange={e => updateStep(i, "message", e.target.value)} inputProps={{ maxLength: 1500 }} helperText="Vazio: usa o texto padrão, quando houver. O consultor pode editar antes de enviar." />
      </div>)}
      <Button startIcon={<Plus size={16} />} disabled={saving || config.steps.length >= 20} onClick={() => {
        const steps = [...config.steps];
        steps.splice(steps.length - 1, 0, { key: `custom_${Date.now()}`, label: "Nova etapa", instruction: "", message: "" });
        set("steps", steps);
      }}>Adicionar etapa</Button>
    </Paper>
    <div className={c.footer}>{!canSave && <span data-testid="copilot-readonly" style={{ fontSize: 13, color: "var(--text-2)", marginRight: "auto" }}>Vale para todos os polos: só o administrador altera.</span>}<Button disabled={saving} onClick={load}>Recarregar</Button><Button variant="contained" color="primary" disabled={!canSave || saving || config.steps.some(s => !s.label.trim())} startIcon={saving ? <CircularProgress size={16} /> : <Save size={16} />} onClick={save}>{saving ? "Salvando…" : "Salvar alterações"}</Button></div>
  </div>;
}
