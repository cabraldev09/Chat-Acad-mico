import React, { useContext, useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  Dialog, DialogContent, DialogActions, Button, Tabs, Tab, TextField, MenuItem, FormControlLabel, Switch,
  Typography, Checkbox, makeStyles, CircularProgress, Chip,
} from "@material-ui/core";
import { Plus, Trash2, RotateCcw, Bot } from "lucide-react";

import IconAction from "../../components/IconAction";
import useIntro from "./useIntro";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import FunctionsTab from "./FunctionsTab";
import HistoryDialog from "./HistoryDialog";

const MODELS = { anthropic: "claude-haiku-5-5", openai: "gpt-4o-mini" };

const DEFAULT_SLOTS = [
  { key: "nome", label: "Nome", required: true },
  { key: "cidade", label: "Cidade", required: true },
  { key: "curso", label: "Curso de interesse", required: true },
  { key: "modalidade", label: "Modalidade (EAD, semipresencial)", required: false },
  { key: "forma_ingresso", label: "Forma de ingresso (vestibular, ENEM, transferência, segunda graduação)", required: false },
  { key: "semestre_transferencia", label: "Semestre em que está (se for transferência)", required: false },
];

const useStyles = makeStyles((theme) => ({
  content: { minHeight: 440, paddingTop: theme.spacing(1) },
  section: { fontSize: 13, fontWeight: 700, color: theme.palette.text.secondary, margin: theme.spacing(2, 0, 0.5) },
  grid: { display: "grid", gap: theme.spacing(1.5), gridTemplateColumns: "1fr 1fr", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr" } },
  slot: { display: "flex", alignItems: "center", gap: theme.spacing(0.5), padding: theme.spacing(0.25, 1), borderRadius: 12, border: `1px solid ${theme.palette.divider}`, marginBottom: theme.spacing(0.75) },
  slotLabel: { flex: 1, minWidth: 0 },
  header: { display: "flex", alignItems: "center", gap: theme.spacing(1.5), padding: theme.spacing(2, 3, 1.25) },
  headBadge: { width: 40, height: 40, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", background: theme.palette.primary.main, flex: "none" },
  headTitle: { fontSize: 18, fontWeight: 700, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  headSub: { fontSize: 13, color: theme.palette.text.secondary },
  tabsWrap: { padding: theme.spacing(0, 3, 1.5) },
}));

const blank = () => ({
  name: "", provider: "anthropic", model: MODELS.anthropic, apiKey: "", systemPrompt: "Você é a assistente virtual de matrículas da instituição. Seja acolhedora, objetiva e responda em português.",
  persona: { tone: "Acolhedor, direto e respeitoso. Trate o aluno pelo primeiro nome.", rules: "Faça uma pergunta por vez.\nSempre convide o aluno a falar com um consultor para a proposta.", forbidden: "Prometer mensalidade fixa até o fim do curso.\nPrometer desconto ou bolsa sem a proposta oficial.\nPedir CPF ou dados de pagamento." },
  handoffMessage: "Vou chamar um consultor da nossa equipe para continuar com você. Um momento, por favor.",
  maxTokens: 350, dailyTokenCap: 300000, handoffAfterTurns: 14, waitSeconds: 4, slots: null, active: true, institutionId: "", queueId: "", whatsappId: "", whatsappIds: [],
});

// The settings of one agent: how it talks and when it answers, what it finds out about the person, and the flows it can start. What it KNOWS, what it
// still cannot answer, tests and numbers live in the Central of the agent.
const AgentEditor = ({ open, agent, initialTab = 0, onClose, onSaved }) => {
  // the agent's own AI key is the administrator's alone (the server refuses it to the coordination too)
  const { user } = useContext(AuthContext) || {};
  const canSetKey = isStrictAdmin(user);
  const classes = useStyles();
  const [tab, setTab] = useState(0);
  const [advanced, setAdvanced] = useState(false);
  const [history, setHistory] = useState(false);
  const [v, setV] = useState(blank());
  const [id, setId] = useState(null);
  const intro = useIntro(String((v.persona && v.persona.assistantName) || "").trim(), (v.persona && v.persona.commercial && v.persona.commercial.greeting) || "");
  const [queues, setQueues] = useState([]);
  const [connections, setConnections] = useState([]);
  const [institutions, setInstitutions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [pinging, setPinging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setAdvanced(initialTab > 0);
    setId(agent ? agent.id : null);
    setV(agent ? { ...blank(), ...agent, persona: { ...blank().persona, ...(agent.persona || {}) }, queueId: agent.queueId || "", whatsappId: "", whatsappIds: [...new Set([agent.whatsappId, ...(Array.isArray(agent.whatsappIds) ? agent.whatsappIds : [])].filter(Boolean).map(Number))] } : blank());
    api.get("/queue").then(({ data }) => setQueues(data)).catch(() => {});
    api.get("/whatsapp").then(({ data }) => setConnections(data)).catch(() => {});
    api.get("/institutions").then(({ data }) => {
      const active = (Array.isArray(data) ? data : []).filter((item) => item.active !== false);
      setInstitutions(active);
      if (!agent) {
        const current = active.find((item) => item.isDefault) || active[0];
        if (current) set("institutionId", current.id);
      }
    }).catch(() => {});
  }, [open, agent, initialTab]);

  const set = (k, val) => setV((cur) => ({ ...cur, [k]: val }));
  const setPersona = (k, val) => setV((cur) => ({ ...cur, persona: { ...cur.persona, [k]: val } }));
  const slots = Array.isArray(v.slots) && v.slots.length ? v.slots : DEFAULT_SLOTS;

  // the draft: changes saved apart while the published version keeps answering (persona.draft); publishing clears it
  const draft = (agent && agent.persona && agent.persona.draft) || null;
  const [draftState, setDraftState] = useState("none");
  useEffect(() => { if (open) setDraftState(draft ? "available" : "none"); }, [open, draft]);
  const payloadOf = () => {
    const persona = { ...(v.persona || {}) };
    delete persona.draft;
    return { ...v, persona, name: v.name.trim(), queueId: v.queueId || null, whatsappId: null, whatsappIds: Array.isArray(v.whatsappIds) ? v.whatsappIds : [], slots: v.slots };
  };
  const openDraft = () => {
    setV((cur) => ({ ...cur, ...draft, persona: { ...blank().persona, ...(draft.persona || cur.persona || {}) } }));
    setDraftState("open");
  };
  const saveDraft = async () => {
    setSaving(true);
    try {
      await api.put(`/ai-agents/${id}/draft`, payloadOf());
      toast.success("Rascunho salvo. Quem atende continua com a versão publicada; teste em Testar (opção “usar o rascunho”) e publique quando estiver pronto.");
      onSaved && onSaved(null, false);
      onClose();
    } catch (err) { toastError(err); }
    setSaving(false);
  };
  const discardDraft = async () => {
    try { await api.delete(`/ai-agents/${id}/draft`); setDraftState("none"); toast.success("Rascunho descartado."); onSaved && onSaved(null, false); } catch (err) { toastError(err); }
  };

  const save = async () => {
    if (!v.name.trim()) { toast.warn("Dê um nome ao agente."); setTab(0); return; }
    if (!v.model.trim()) { toast.warn("Informe o modelo do agente."); setTab(0); return; }
    setSaving(true);
    try {
      const payload = payloadOf();
      const { data } = id ? await api.put(`/ai-agents/${id}`, payload) : await api.post("/ai-agents", payload);
      toast.success(id ? "Publicado: o agente já atende assim." : "Agente criado.");
      onSaved && onSaved(data, !id);
      onClose();
    } catch (err) {
      toastError(err);
    }
    setSaving(false);

  };

  const updateSlot = (i, patch) => set("slots", slots.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const addSlot = () => set("slots", [...slots, { key: `campo_${slots.length + 1}`, label: "", required: false }]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <div className={classes.header}>
        <span className={classes.headBadge}><Bot size={22} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className={classes.headTitle}>{v.name.trim() || "Novo agente de IA"}</div>
          <div className={classes.headSub}>{v.provider === "openai" ? "OpenAI" : "Claude"} · {v.model || "sem modelo"}</div>
        </div>
        <Chip size="small" label={v.active ? "Ativo" : "Desligado"} color={v.active ? "primary" : "default"} />
      </div>
      {id && draft && draftState !== "none" && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 24px", background: "rgba(245,158,11,.12)", borderBottom: "1px solid rgba(245,158,11,.35)", fontSize: 13 }}>
          <span style={{ flex: "1 1 240px" }}>
            {draftState === "open"
              ? "Você está vendo o rascunho. “Publicar” coloca estas mudanças no atendimento; “Salvar rascunho” guarda sem publicar."
              : `Há mudanças não publicadas (rascunho salvo em ${new Date(draft.savedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}).`}
          </span>
          {draftState === "available" && <Button size="small" variant="outlined" onClick={openDraft}>Abrir rascunho</Button>}
          <Button size="small" onClick={discardDraft}>Descartar rascunho</Button>
        </div>
      )}
      {advanced && (
        <div className={classes.tabsWrap}>
          <Tabs value={tab} onChange={(e, t) => setTab(t)} variant="scrollable" scrollButtons="auto">
            <Tab style={{ minWidth: 0 }} label="Atendimento" />
            <Tab style={{ minWidth: 0 }} label="O que descobrir do cliente" />
            <Tab style={{ minWidth: 0 }} label="Ações automáticas" />
            <Tab style={{ minWidth: 0 }} label="Automação e retomada" />
          </Tabs>
        </div>
      )}

      <DialogContent dividers className={classes.content}>
        {tab === 0 && (
          <>
            <div className={classes.grid}>
              <TextField variant="outlined" margin="dense" label="Nome interno (só a equipe vê)" required value={v.name} onChange={(e) => set("name", e.target.value)} helperText="Para achar o agente na lista. O cliente vê o nome de apresentação abaixo." />
              <TextField select variant="outlined" margin="dense" label="Universidade" required value={v.institutionId || ""} onChange={(e) => set("institutionId", e.target.value)} helperText="O agente e a base de conhecimento atendem somente esta universidade.">
                {institutions.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}{item.isDefault ? " (padrão)" : ""}</MenuItem>)}
              </TextField>
              <FormControlLabel style={{ marginTop: 8 }} control={<Switch color="primary" checked={!!v.active} onChange={(e) => set("active", e.target.checked)} />} label={v.active ? "Ativo: responde os alunos" : "Desligado"} />

              <span />
            </div>

            <div className={classes.section}>Como ele se apresenta</div>
            <TextField fullWidth variant="outlined" margin="dense" label="Nome com que ele se apresenta" placeholder="Estela" value={v.persona.assistantName || ""} onChange={(e) => setPersona("assistantName", e.target.value)}
              helperText={intro ? `Na primeira mensagem de toda conversa: “${intro}”. A instituição vem de Configurações → Geral.` : "O nome que o cliente vê e que assina as mensagens."} />

            <div className={classes.section}>Como o agente fala</div>
            <TextField fullWidth variant="outlined" margin="dense" label="Tom de voz" value={v.persona.tone || ""} onChange={(e) => setPersona("tone", e.target.value)} />
            <TextField fullWidth variant="outlined" margin="dense" label="Mensagem ao passar para a equipe" value={v.handoffMessage || ""} onChange={(e) => set("handoffMessage", e.target.value)} />
            <div className={classes.grid} style={{ marginTop: 6 }}>
              {[
                ["emoji", "Usar emojis nas respostas", v.persona.emoji === true],
                ["splitMessages", "Dividir respostas longas em mensagens curtas", v.persona.splitMessages !== false],
                ["limitSubjects", "Falar só de assuntos da instituição", v.persona.limitSubjects !== false],
                ["signMessages", "Assinar com o nome do assistente", v.persona.signMessages === true],
              ].map(([key, label, on]) => (
                <FormControlLabel key={key} control={<Switch color="primary" checked={on} onChange={(e) => setPersona(key, e.target.checked)} />} label={label} />
              ))}
            </div>
            <Typography variant="caption" color="textSecondary" display="block" style={{ marginTop: 10 }}>
              {v.active ? "O agente está ligado: responde os alunos assim que você salvar." : "O agente está desligado. Ligue acima para ele começar a atender."} Os cursos e as grades vêm do cadastro do sistema.
            </Typography>

            <button type="button" onClick={() => setAdvanced((x) => !x)} aria-expanded={advanced} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", border: "1px solid rgba(100,116,139,.3)", borderRadius: 12, padding: "10px 14px", margin: "18px 0 4px", background: "transparent", color: "inherit", fontFamily: "inherit", fontWeight: 600, cursor: "pointer" }}>
              {advanced ? "Esconder configurações avançadas" : "Configurações avançadas"} <span style={{ fontWeight: 400, opacity: 0.7, fontSize: 12.5 }}>{advanced ? "" : "instruções detalhadas, modelo, chave, avisos, o que descobrir e ações"}</span>
            </button>
            {advanced && (
              <>
            <div className={classes.section}>Instruções detalhadas</div>
            <TextField fullWidth multiline rows={3} variant="outlined" margin="dense" label="Quem é o agente" value={v.systemPrompt || ""} onChange={(e) => set("systemPrompt", e.target.value)} />
            <div className={classes.grid}>
              <TextField multiline rows={4} variant="outlined" margin="dense" label="Regras do atendimento (uma por linha)" value={v.persona.rules || ""} onChange={(e) => setPersona("rules", e.target.value)} />
              <TextField multiline rows={4} variant="outlined" margin="dense" label="Nunca fazer (uma por linha)" value={v.persona.forbidden || ""} onChange={(e) => setPersona("forbidden", e.target.value)} />
            </div>

            <div className={classes.section}>Modelo de IA</div>
            <div className={classes.grid}>
              <TextField select variant="outlined" margin="dense" label="Provedor" disabled={!canSetKey && !!(agent && agent.apiKey)} helperText={!canSetKey && agent && agent.apiKey ? "Este agente usa a chave própria do administrador: só ele troca o provedor." : undefined} value={v.provider} onChange={(e) => setV({ ...v, provider: e.target.value, model: MODELS[e.target.value] })}>
                <MenuItem value="anthropic">Anthropic (Claude)</MenuItem>
                <MenuItem value="openai">OpenAI (GPT)</MenuItem>
              </TextField>
              <TextField variant="outlined" margin="dense" label="Modelo" required value={v.model} onChange={(e) => set("model", e.target.value)} helperText={v.provider === "openai" ? "Modelo pequeno gasta menos. Sugestão: gpt-4o-mini. O nome precisa existir na sua conta da OpenAI." : "Modelo pequeno gasta menos. Sugestão: claude-haiku-5-5."} />
              <TextField variant="outlined" margin="dense" type="password" label="Chave de IA própria (opcional)" disabled={!canSetKey} value={v.apiKey || ""} onChange={(e) => set("apiKey", e.target.value)} helperText={!canSetKey ? "Só o administrador põe ou troca a chave própria do agente." : v.apiKey ? "Esta chave vale só para este agente. Se trocou de provedor, use uma chave do provedor novo ou apague esta." : "Se ficar vazio, usa a chave de IA geral."} />
              {agent && agent.id && (
                <Button variant="outlined" size="small" disabled={pinging} onClick={async () => { setPinging(true); try { const { data } = await api.post(`/ai-agents/${agent.id}/ping`); toast.success(`Conexão ok: ${data.model} respondeu em ${(data.ms / 1000).toFixed(1)} s.`); } catch (err) { toastError(err); } setPinging(false); }}>{pinging ? "Testando..." : "Testar conexão (usa o que está salvo)"}</Button>
              )}
              <span />
            </div>


            <div className={classes.section}>Aprender e avisar você</div>
            <FormControlLabel control={<Switch color="primary" checked={v.learnFromTeam !== false} onChange={(e) => set("learnFromTeam", e.target.checked)} />}
              label={v.learnFromTeam !== false ? "Aprender com as respostas da equipe: ligado" : "Aprender com as respostas da equipe: desligado"} />
            <div className={classes.grid}>
              <TextField variant="outlined" margin="dense" label="WhatsApp para receber os avisos" placeholder="(69) 99999-0000" value={v.reviewNumber || ""} onChange={(e) => set("reviewNumber", e.target.value)}
                helperText="Quando o agente não souber algo, e quando a equipe responder, você recebe uma mensagem para revisar. Deixe vazio para não receber." />
              <TextField select variant="outlined" margin="dense" label="Enviar os avisos pela conexão" value={v.reviewWhatsappId || ""} onChange={(e) => set("reviewWhatsappId", e.target.value)} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}>
                <MenuItem value="">Conexão padrão</MenuItem>
                {connections.map((c) => (<MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>))}
              </TextField>
            </div>
            <TextField fullWidth variant="outlined" margin="dense" label="O que dizer ao aluno quando o agente não souber" value={v.persona.unknownMessage || ""} onChange={(e) => setPersona("unknownMessage", e.target.value)} placeholder="Ótima pergunta! Vou confirmar essa informação com a nossa equipe e já te respondo." />

            <div className={classes.section}>Quando atende</div>
            <div className={classes.grid}>
              <TextField select variant="outlined" margin="dense" label="Fila" value={v.queueId} onChange={(e) => set("queueId", e.target.value)} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}>
                <MenuItem value="">Todas as filas</MenuItem>
                {queues.map((q) => (<MenuItem key={q.id} value={q.id}>{q.name}</MenuItem>))}
              </TextField>
              <TextField select variant="outlined" margin="dense" label="Conexões" value={v.whatsappIds || []} onChange={(e) => set("whatsappIds", e.target.value)} InputLabelProps={{ shrink: true }}
                helperText="Marque todas em que este agente atende (por exemplo o número do QR Code e o da API oficial). Sem nenhuma marcada, atende as que não têm outro agente."
                SelectProps={{ multiple: true, displayEmpty: true, renderValue: (sel) => (sel.length ? connections.filter((c) => sel.includes(c.id)).map((c) => c.name).join(", ") || `${sel.length} conexão(ões)` : "Todas as conexões") }}>
                {connections.map((c) => (<MenuItem key={c.id} value={c.id}><Checkbox color="primary" size="small" checked={(v.whatsappIds || []).includes(c.id)} />{c.name}</MenuItem>))}
              </TextField>
            </div>

            <div className={classes.section}>Limites (para gastar pouco)</div>
            <div className={classes.grid}>
              <TextField type="number" variant="outlined" margin="dense" label="Esperar o aluno terminar de escrever (segundos)" value={v.waitSeconds} onChange={(e) => set("waitSeconds", Number(e.target.value))} helperText="Várias mensagens seguidas viram uma resposta só." />
              <TextField type="number" variant="outlined" margin="dense" label="Tamanho máximo de cada resposta (tokens)" value={v.maxTokens} onChange={(e) => set("maxTokens", Number(e.target.value))} helperText="Limite de geração, incluindo ferramentas. Respostas curtas reduzem o consumo." />
              <TextField type="number" variant="outlined" margin="dense" label="Mensagens recentes na memória" value={v.maxHistory || 12} onChange={(e) => set("maxHistory", Number(e.target.value))} helperText="De 6 a 24. O resumo preserva o contexto anterior." />
              <TextField type="number" variant="outlined" margin="dense" label="Passar para a equipe após quantas respostas" value={v.handoffAfterTurns} onChange={(e) => set("handoffAfterTurns", Number(e.target.value))} />
              <TextField type="number" variant="outlined" margin="dense" label="Limite diário de tokens (0 = sem limite)" value={v.dailyTokenCap} onChange={(e) => set("dailyTokenCap", Number(e.target.value))} helperText="Ao atingir, o agente passa as conversas para a equipe." />
            </div>
              </>
            )}
          </>
        )}
        {tab === 1 && (
          <>
            <Typography variant="body2" color="textSecondary" gutterBottom>
              O agente conversa até descobrir os campos obrigatórios. Quando todos estiverem preenchidos, o lead é atualizado, a conversa vai para a equipe comercial do polo do aluno com um resumo, e um consultor recebe uma tarefa.
            </Typography>
            {slots.map((s, i) => (
              <div key={s.key + i} className={classes.slot}>
                <TextField className={classes.slotLabel} margin="dense" label="O que descobrir" value={s.label} onChange={(e) => updateSlot(i, { label: e.target.value })} />
                <FormControlLabel control={<Checkbox color="primary" checked={!!s.required} onChange={(e) => updateSlot(i, { required: e.target.checked })} />} label="Obrigatório" />
                <IconAction title="Remover este campo" disabled={slots.length <= 1} onClick={() => set("slots", slots.filter((_, k) => k !== i))}><Trash2 size={16} /></IconAction>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <Button size="small" variant="outlined" startIcon={<Plus size={15} />} onClick={addSlot} disabled={slots.length >= 10}>Adicionar campo</Button>
              <Button size="small" variant="outlined" startIcon={<RotateCcw size={15} />} onClick={() => set("slots", null)}>Voltar ao padrão</Button>
            </div>
            <Typography variant="caption" color="textSecondary" display="block" style={{ marginTop: 12 }}>Clique em “Salvar agente” para guardar as mudanças de todas as abas.</Typography>
          </>
        )}
        {tab === 2 && <FunctionsTab value={v.functions} onChange={(list) => set("functions", list)} />}

        {tab === 3 && (
          <>
            <Typography variant="body2" color="textSecondary" gutterBottom>
              Ative apenas o que o agente pode fazer. As orientações valem em todas as conversas; os dados coletados seguem para a equipe preparar a proposta.
            </Typography>
            <FormControlLabel control={<Switch color="primary" checked={v.persona.guideSale !== false} onChange={(e) => setPersona("guideSale", e.target.checked)} />} label="Conduzir para a matrícula e terminar com um próximo passo" />
            <FormControlLabel control={<Switch color="primary" checked={v.persona.readyAnswers === true} onChange={(e) => setPersona("readyAnswers", e.target.checked)} />} label="Usar respostas prontas de FAQ sem consultar a IA" />
            <Typography variant="caption" color="textSecondary" display="block">Economiza tokens, mas envia o texto aprovado da FAQ diretamente. Desligado, a IA adapta a resposta às orientações e ao contexto.</Typography>
            <FormControlLabel control={<Switch color="primary" checked={v.persona.simulateScholarship === true} onChange={(e) => setPersona("simulateScholarship", e.target.checked)} />} label="Permitir estimativa de bolsa com percentual informado pelo aluno" />
            <Typography variant="caption" color="textSecondary" display="block">Estimativa não é uma oferta. O agente não escolhe descontos nem confirma matrícula ou pagamento.</Typography>
            <div className={classes.section}>Retomar quando o lead não responder</div>
            <FormControlLabel control={<Switch color="primary" checked={v.persona.followUp?.enabled === true} onChange={(e) => setPersona("followUp", { ...(v.persona.followUp || {}), enabled: e.target.checked })} />} label="Enviar uma mensagem de retomada" />
            <TextField fullWidth type="number" variant="outlined" margin="dense" label="Minutos sem resposta" value={v.persona.followUp?.minutes ?? 30} disabled={!v.persona.followUp?.enabled} onChange={(e) => setPersona("followUp", { ...(v.persona.followUp || {}), minutes: Number(e.target.value) })} inputProps={{ min: 5, max: 1380 }} helperText="De 5 a 1.380 minutos. Verificado a cada minuto, respeitando o horário da conexão." />
            <TextField fullWidth multiline rows={2} variant="outlined" margin="dense" label="Mensagem de retomada" value={v.persona.followUp?.message ?? "Posso continuar te ajudando com sua matrícula?"} disabled={!v.persona.followUp?.enabled} onChange={(e) => setPersona("followUp", { ...(v.persona.followUp || {}), message: e.target.value })} inputProps={{ maxLength: 600 }} />
            <Typography variant="body2" color="textSecondary" style={{ marginTop: 12 }}>
              Uma retomada por período sem resposta, sem chamada à IA. Para quando o lead responde, pede para parar ou um atendente assume. Enviada somente nas primeiras 23 horas desde a última mensagem do lead; não usa templates pagos para reabrir conversas. A Meta pode cobrar pela mensagem conforme o canal e a tabela da sua conta.
            </Typography>
          </>
        )}
      </DialogContent>
      <DialogActions>
        {id && <Button onClick={() => setHistory(true)} style={{ marginRight: "auto" }}>Histórico de alterações</Button>}
        <Button onClick={onClose}>Fechar</Button>
        {id && <Button variant="outlined" color="primary" onClick={saveDraft} disabled={saving} title="Guarda as mudanças sem mudar o atendimento: dá para testar antes de publicar">Salvar rascunho</Button>}
        <Button variant="contained" color="primary" onClick={save} disabled={saving} disableElevation>{saving ? <CircularProgress size={18} /> : id ? "Publicar" : "Criar agente"}</Button>
      </DialogActions>
      {id && <HistoryDialog open={history} agentId={id} onClose={() => setHistory(false)} onRestored={() => { setHistory(false); onClose(); }} />}
    </Dialog>
  );
};

export default AgentEditor;
