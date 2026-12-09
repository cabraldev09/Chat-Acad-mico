import React, { useCallback, useContext, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, FormControlLabel, InputAdornment, MenuItem, Switch, TextField, Typography, makeStyles } from "@material-ui/core";
import { Trash2 } from "lucide-react";

import TimezoneSelect from "../../components/TimezoneSelect";
import { EfiSettings, HoursAndAlerts, Distribution } from "../CRM/Settings";
import { SetCard, Fields, Fold, SaveBar, Gap } from "./ui";
import Operations from "./Operations";
import { useCompany } from "../../context/Company/CompanyContext";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import openSocket from "../../services/socket-io";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";
import { Skeleton } from "../../components/ui";
import { BUILD } from "../../utils/versionWatch";
import { confirmDialog } from "../../components/ConfirmDialog";
import { appTz } from "../../utils/appTime";

// The pages of Configurações written here (the others have files of their own): Geral, Horário e prazos, Distribuição e lembretes,
// Tutoria, Pagamentos, Regras acadêmicas, E-mail and Erros de tela, plus the two hooks that load the settings and the CRM rules.
const useStyles = makeStyles(() => ({
  hint: { fontSize: 12.5, color: "var(--text-2)" },
  row: { display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" },
  cardTitle: { fontWeight: 600, fontSize: 15 },
}));

// the shape of a page that is loading
export const Loading = () => (
  <div style={{ display: "grid", gap: 12 }} aria-busy="true" aria-label="Carregando">
    <Skeleton height={120} style={{ borderRadius: 12 }} />
    <Skeleton height={72} style={{ borderRadius: 12 }} />
  </div>
);

const HOURS = [4, 8, 12, 24, 48, 72];
const REMINDER = [0, 15, 30, 60, 120];

// the settings of the system, saved as soon as they change
// a failed load never shows the forms with default values (a change there would overwrite the real settings): it shows the error
export const useSettings = () => {
  const [values, setValues] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailed(false);
    api.get("/settings").then(({ data }) => setValues(Object.fromEntries(data.map((s) => [s.key, s.value])))).catch((e) => { toastError(e); setFailed(true); });
    const socket = openSocket();
    socket.on("settings", (d) => { if (d.action === "update") setValues((cur) => ({ ...cur, [d.setting.key]: d.setting.value })); });
    return () => socket.disconnect();
  }, [attempt]);
  const save = useCallback(async (key, value) => {
    let previous;
    setValues((cur) => { previous = cur && cur[key]; return { ...cur, [key]: value }; });
    // true: saved. false: refused or failed (the value goes back and the error is shown): who asked may say something else only after a true
    try { await api.put(`/settings/${key}`, { value: String(value) }); toast.success("Configuração salva."); return true; } catch (err) { setValues((cur) => ({ ...cur, [key]: previous })); toastError(err); return false; }
  }, []);
  return [values, save, failed, () => setAttempt((n) => n + 1)];
};

// the CRM rules (distribution, hours, form...) live in their own endpoint
export const useCrm = (enabled) => {
  const [s, setS] = useState({});
  const [users, setUsers] = useState([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    setFailed(false);
    api.get("/crm/settings").then(({ data }) => setS(data)).catch((e) => { toastError(e); setFailed(true); });
    fetchAllUsersPage().then(({ data }) => setUsers(data.users || [])).catch(() => undefined);
  }, [enabled, attempt]);
  const save = async (patch) => {
    try { const { data } = await api.put("/crm/settings", patch); setS(data); toast.success("Salvo."); return true; } catch (err) { toastError(err); return false; }
  };
  return { s, setS, save, users, failed, retry: () => setAttempt((n) => n + 1) };
};

export const Geral = ({ values, save }) => {
  // without a name chosen: the name of the company of the installation (Configurações → Empresa e marca)
  const { company } = useCompany();
  const fallback = company.name || "";
  return (
  <SetCard title="Instituição" sub="O nome que o assistente de IA usa para se apresentar e nas mensagens prontas. Todos os horários e o “hoje” dos relatórios seguem o fuso.">
    <Fields>
      <TextField variant="outlined" size="small" label="Nome da instituição" defaultValue={values.institution_name || fallback}
        inputProps={{ maxLength: 80 }} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== (values.institution_name || fallback)) save("institution_name", v); }} />
      <TimezoneSelect value={values.appTimezone || appTz()} onChange={(v) => save("appTimezone", v)} />
    </Fields>
  </SetCard>
  );
};

export const Horario = ({ values, save, crm }) => (
  <>
    <SetCard title="Expediente e lead sem resposta" sub="Com o horário ligado, o tempo de resposta e os alertas contam só as horas de trabalho.">
      <HoursAndAlerts s={crm.s} save={crm.save} />
    </SetCard>
    <Operations part="prazos" />
    <SetCard title="Meta de tempo de resposta" sub="Usada nas Estatísticas para contar quem foi respondido no prazo. Salva ao escolher.">
      <Fields>
        <TextField select variant="outlined" size="small" label="Responder em até" value={Number(values.response_sla_minutes || 15)} onChange={(e) => save("response_sla_minutes", e.target.value)} InputLabelProps={{ shrink: true }}>
          {[5, 10, 15, 30, 60].map((m) => (<MenuItem key={m} value={m}>{m} minutos</MenuItem>))}
        </TextField>
      </Fields>
    </SetCard>
  </>
);

export const Atendimento = ({ values, save, crm }) => {
  const reactivationOff = String(values.ai_reactivation ?? "1") === "0";
  return (
    <>
      <Distribution s={crm.s} setS={crm.setS} save={crm.save} users={crm.users} />
      <SetCard title="Lembretes automáticos" sub="Salvos ao escolher. O agente manda “Tá por aí?” depois do silêncio e mais dois lembretes no horário comercial; quem continua sem responder vai para o consultor.">
        <Fields>
          <TextField select variant="outlined" size="small" label="Lembrar quem largou o chatbot após" value={Number(values.chatbot_reminder_minutes ?? 30)} onChange={(e) => save("chatbot_reminder_minutes", e.target.value)} InputLabelProps={{ shrink: true }}>
            {REMINDER.map((m) => (<MenuItem key={m} value={m}>{m === 0 ? "Não lembrar" : `${m} minutos`}</MenuItem>))}
          </TextField>
          <Gap />
          <TextField select variant="outlined" size="small" label="Lembretes do agente de IA" value={reactivationOff ? "0" : "1"} onChange={(e) => save("ai_reactivation", e.target.value)} InputLabelProps={{ shrink: true }}>
            <MenuItem value="1">Ligados</MenuItem>
            <MenuItem value="0">Desligados</MenuItem>
          </TextField>
          <TextField select variant="outlined" size="small" label="Primeiro lembrete do agente após" value={Number(values.ai_reactivation_minutes ?? 10)} onChange={(e) => save("ai_reactivation_minutes", e.target.value)} InputLabelProps={{ shrink: true }} disabled={reactivationOff} inputProps={{ "data-testid": "ai-reactivation-minutes" }}>
            {[5, 10, 15, 20, 30, 60].map((m) => (<MenuItem key={m} value={m}>{m} minutos</MenuItem>))}
          </TextField>
        </Fields>
      </SetCard>
      <Operations part="acompanhamento" />
      <Operations part="equipe" />
    </>
  );
};

export const Tutoria = ({ values, save }) => {
  const classes = useStyles();
  const { whatsApps } = useContext(WhatsAppsContext);
  const numbers = (whatsApps || []).filter((w) => (w.channel || "whatsapp") === "whatsapp" || w.channel === "whatsapp_cloud");
  // the old default number (before Conexões → Função do número = Tutoria) only shows where it is still set
  const legacy = Number(values.tutoria_whatsapp_id || 0) > 0;
  return (
    <>
      <SetCard title="Boas-vindas do tutor" sub="O texto que o tutor recebe pronto na conversa do aluno recém-matriculado. O tutor edita e envia; o sistema nunca envia sozinho. Cada tutor pode ter o próprio em Ambientação.">
        <TextField fullWidth multiline rows={5} variant="outlined" label="Mensagem de boas-vindas da empresa"
          defaultValue={values.onboarding_welcome_template || ""} key={values.onboarding_welcome_template || "vazio"}
          placeholder="{{saudacao}} Eu sou {{tutor}}, tutor(a) da {{instituicao}}[[ no polo {{polo}}]], e vou acompanhar você[[ no curso de {{curso}}]]..."
          onBlur={(e) => { if (e.target.value !== (values.onboarding_welcome_template || "")) save("onboarding_welcome_template", e.target.value); }}
          InputLabelProps={{ shrink: true }} />
        <div className={classes.hint}>Variáveis: {"{{saudacao}}"}, {"{{primeiro_nome}}"}, {"{{nome}}"}, {"{{tutor}}"}, {"{{polo}}"}, {"{{curso}}"} e {"{{instituicao}}"}. O trecho entre [[ e ]] só aparece quando as variáveis dentro dele têm valor. Em branco, vale o texto padrão.</div>
      </SetCard>
      <SetCard title="Número e prazo" sub="Ao confirmar a matrícula, o aluno recebe o número da tutoria para salvar. Passado o prazo sem contato, a tutoria e a coordenação são avisadas.">
        <Fields>
          <TextField variant="outlined" size="small" label="Número da tutoria (com DDD)" placeholder="69 99325-8103" helperText="Em branco, usa o número da conexão de Tutoria"
            defaultValue={values.tutoria_numero || ""} key={`tn-${values.tutoria_numero || ""}`} InputLabelProps={{ shrink: true }}
            onBlur={(e) => { const v = e.target.value.replace(/\D/g, ""); const full = v && (v.length === 10 || v.length === 11) ? `55${v}` : v; if (full !== (values.tutoria_numero || "")) save("tutoria_numero", full); }} />
          <TextField select variant="outlined" size="small" label="Avisar sem primeiro contato após" value={Number(values.onboarding_sla_hours || 24)} onChange={(e) => save("onboarding_sla_hours", e.target.value)} InputLabelProps={{ shrink: true }}>
            {HOURS.map((h) => (<MenuItem key={h} value={h}>{h} horas</MenuItem>))}
          </TextField>
        </Fields>
      </SetCard>
      {legacy && (
        <SetCard title="Número padrão da tutoria (instalações antigas)" sub="Prefira marcar o número em Conexões → Função do número = Tutoria. Escolha “Nenhum” depois disso.">
          <Fields>
            <TextField select variant="outlined" size="small" label="Número padrão da tutoria" value={Number(values.tutoria_whatsapp_id || 0)} onChange={(e) => save("tutoria_whatsapp_id", e.target.value)} InputLabelProps={{ shrink: true }}>
              <MenuItem value={0}>Nenhum</MenuItem>
              {numbers.map((w) => (<MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>))}
            </TextField>
          </Fields>
        </SetCard>
      )}
    </>
  );
};

export const Pagamentos = () => {
  const [stages, setStages] = useState([]);
  useEffect(() => { api.get("/lead-stages").then(({ data }) => setStages(data)).catch(() => undefined); }, []);
  return <EfiSettings stages={stages} />;
};

// the rules of the academic engine (curricular and academic analysis): how many extra disciplines a semester takes
// the same rules for every polo: only the administrator changes them; the coordination reads them
export const RegrasAcademicas = ({ canSave = false }) => {
  const classes = useStyles();
  const [r, setR] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/analysis/rules").then(({ data }) => { setR(data); setSaved(data); }).catch(toastError); }, []);
  if (!r) return <Loading />;
  const add = r.additionalSemesterCapacityRule || { type: "SAME_AS_LAST_PERIOD" };
  const save = async () => {
    setBusy(true);
    try { const { data } = await api.put("/analysis/rules", r); setR(data); setSaved(data); toast.success("Regras salvas. As próximas análises e recálculos já usam estes valores."); } catch (e) { toastError(e); }
    setBusy(false);
  };
  return (
    <SetCard title="Regras das previsões" sub="Valem para a análise curricular e para a acadêmica. Uma análise já feita só muda quando for recalculada.">
      <div className={classes.row}>
        <TextField size="small" variant="outlined" type="number" label="Disciplinas extras por semestre" value={r.extraSubjectsAllowed} onChange={(e) => setR({ ...r, extraSubjectsAllowed: e.target.value })} style={{ width: 240 }} InputLabelProps={{ shrink: true }} helperText="Hoje: +3 além das do período" />
        <TextField size="small" variant="outlined" type="number" label="Máximo de disciplinas por semestre" value={r.maximumSubjectsPerSemester ?? ""} onChange={(e) => setR({ ...r, maximumSubjectsPerSemester: e.target.value === "" ? null : e.target.value })} style={{ width: 260 }} InputLabelProps={{ shrink: true }} helperText="Em branco: sem teto" />
        <TextField size="small" variant="outlined" type="number" label="Semestres adicionais simulados" value={r.maxAdditionalSemesters} onChange={(e) => setR({ ...r, maxAdditionalSemesters: e.target.value })} style={{ width: 230 }} InputLabelProps={{ shrink: true }} helperText="Limite de segurança" />
      </div>
      <div className={classes.row}>
        <TextField select size="small" variant="outlined" label="Se sobrar pendência depois do último período" value={add.type} onChange={(e) => setR({ ...r, additionalSemesterCapacityRule: e.target.value === "FIXED_VALUE" ? { type: "FIXED_VALUE", value: add.value || 11 } : { type: e.target.value } })} style={{ minWidth: 0, width: "100%", maxWidth: 420 }} InputLabelProps={{ shrink: true }}>
          <MenuItem value="SAME_AS_LAST_PERIOD">Cria semestres com a mesma capacidade do último período</MenuItem>
          <MenuItem value="FIXED_VALUE">Cria semestres com um número fixo de disciplinas</MenuItem>
          <MenuItem value="UNCONFIGURED">Não cria: a previsão fica em aberto com aviso</MenuItem>
        </TextField>
        {add.type === "FIXED_VALUE" && <TextField size="small" variant="outlined" type="number" label="Disciplinas por semestre" value={add.value || ""} onChange={(e) => setR({ ...r, additionalSemesterCapacityRule: { type: "FIXED_VALUE", value: e.target.value } })} style={{ width: 200 }} InputLabelProps={{ shrink: true }} />}
        <FormControlLabel control={<Switch color="primary" checked={!!r.reviewCountsAsPending} onChange={(e) => setR({ ...r, reviewCountsAsPending: e.target.checked })} />} label="Disciplina “a revisar” conta como pendente" />
      </div>
      {canSave ? <SaveBar dirty={JSON.stringify(r) !== JSON.stringify(saved)} busy={busy} onSave={save} onDiscard={() => setR(saved)} />
        : <Typography className={classes.hint} data-testid="rules-readonly">Valem para todos os polos: só o administrador altera.</Typography>}
    </SetCard>
  );
};

// the e-mail the system sends from ("Esqueci minha senha", the team, the affiliates, the student portal): an SMTP account or Resend.
// The password and the key are typed here and never come back.
export const Email = () => {
  const classes = useStyles();
  const [f, setF] = useState(null);
  const [savedF, setSavedF] = useState(null);
  const [pass, setPass] = useState("");
  const [key, setKey] = useState("");
  const [inbound, setInbound] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/mail/settings").then(({ data }) => { setF(data); setSavedF(data); }).catch(toastError); }, []);
  if (!f) return <Loading />;
  const dirty = JSON.stringify(f) !== JSON.stringify(savedF) || !!pass.trim() || !!key.trim() || !!inbound.trim();
  const set = (k) => (e) => { const value = e.target.value; setF((cur) => ({ ...cur, [k]: value })); };
  const resend = f.provider === "resend";
  const ready = resend ? f.hasResendKey && !!f.fromEmail : f.hasPassword;
  const save = async () => {
    setBusy(true);
    try {
      const body = { provider: f.provider || "smtp", fromName: f.fromName, replyTo: f.replyTo || "" };
      if (resend) Object.assign(body, { fromEmail: f.fromEmail || "", forwardTo: f.forwardTo || "" });
      else Object.assign(body, { host: f.host, port: Number(f.port), secure: !!f.secure, user: f.user });
      if (pass.trim()) body.pass = pass;
      if (key.trim()) body.resendKey = key.trim();
      if (inbound.trim()) body.inboundSecret = inbound.trim();
      const { data } = await api.put("/mail/settings", body);
      setF(data);
      setSavedF(data);
      setPass("");
      setKey("");
      setInbound("");
      toast.success("E-mail salvo.");
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  const test = async () => {
    setBusy(true);
    try { const { data } = await api.post("/mail/test", {}); toast.success(`E-mail de teste enviado para ${data.to}.`); } catch (e) { toastError(e); }
    setBusy(false);
  };
  const secret = (label, value, onChange, placeholder) => (
    <TextField size="small" variant="outlined" label={label} type={show ? "text" : "password"} value={value} onChange={onChange} fullWidth autoComplete="new-password"
      placeholder={placeholder} InputLabelProps={{ shrink: true }}
      InputProps={{ endAdornment: <InputAdornment position="end"><Button size="small" onClick={() => setShow((v) => !v)}>{show ? "Ocultar" : "Mostrar"}</Button></InputAdornment> }} />
  );
  return (
    <SetCard title="Conta que envia" sub="Todos os e-mails do sistema saem daqui: senha, boas-vindas da equipe, afiliados, portal do aluno e avisos.">
      <TextField select size="small" variant="outlined" label="Como enviar" value={f.provider || "smtp"} onChange={set("provider")} style={{ maxWidth: 360 }} InputLabelProps={{ shrink: true }}>
        <MenuItem value="resend">Resend (recomendado)</MenuItem>
        <MenuItem value="smtp">Conta de e-mail (SMTP, ex.: Gmail)</MenuItem>
      </TextField>
      {resend ? (
        <>
          <div className={classes.hint}>
            Use uma chave do Resend com Full access (a Sending access só envia: não lê os e-mails recebidos, e eles deixam de ser encaminhados) e um remetente do domínio verificado, por exemplo nao-responda@mail.suaempresa.com.br.
          </div>
          {secret(f.hasResendKey ? "Chave do Resend (já salva; cole só para trocar)" : "Chave do Resend", key, (e) => { const value = e.target.value; setKey(value); }, f.hasResendKey ? "••••••••" : "re_...")}
          <TextField size="small" variant="outlined" label="E-mail que envia (domínio verificado)" value={f.fromEmail || ""} onChange={set("fromEmail")} fullWidth InputLabelProps={{ shrink: true }} />
          <div className={classes.cardTitle} style={{ marginTop: 8 }}>E-mails recebidos</div>
          <div className={classes.hint}>
            Cada pessoa da equipe tem um endereço com o próprio nome (ex.: joao.silva@mail.suaempresa.com.br). O que chega nele é encaminhado, com anexos, para o e-mail cadastrado dela no Chat. Endereços sem dono (ou nomes repetidos) vão para o e-mail abaixo; sem ele, para os administradores. No Resend, o webhook “email.received” aponta para o endereço da API terminado em /webhooks/resend.
          </div>
          <TextField size="small" variant="outlined" label="Endereço sem dono vai para" value={f.forwardTo || ""} onChange={set("forwardTo")} fullWidth placeholder="gerencia@exemplo.com" InputLabelProps={{ shrink: true }} />
          {(f.aliases || []).length > 0 && (
            <div className={classes.hint}>
              <b>Endereço de cada pessoa</b>
              {(f.aliases || []).map((a) => (
                <div key={a.address + a.name}>{a.name}: {a.address} → {a.shared ? "nome repetido, vai para o endereço sem dono" : a.forwardsTo}</div>
              ))}
            </div>
          )}
          {secret(f.hasInboundSecret ? "Segredo do webhook (já salvo; cole só para trocar)" : "Segredo do webhook do Resend", inbound, (e) => { const value = e.target.value; setInbound(value); }, f.hasInboundSecret ? "••••••••" : "whsec_...")}
        </>
      ) : (
        <>
          <div className={classes.hint}>
            Para uma conta Gmail, ative a verificação em duas etapas, crie uma “senha de app” em myaccount.google.com/apppasswords e digite aqui.
          </div>
          <TextField size="small" variant="outlined" label="E-mail que envia" value={f.user || ""} onChange={set("user")} fullWidth InputLabelProps={{ shrink: true }} />
          {secret(f.hasPassword ? "Senha de app (já salva; digite só para trocar)" : "Senha de app", pass, (e) => { const value = e.target.value; setPass(value); }, f.hasPassword ? "••••••••" : "xxxx xxxx xxxx xxxx")}
          <div className={classes.row}>
            <TextField size="small" variant="outlined" label="Servidor" value={f.host || ""} onChange={set("host")} style={{ flex: 1, minWidth: 200 }} InputLabelProps={{ shrink: true }} />
            <TextField size="small" variant="outlined" label="Porta" type="number" value={f.port || ""} onChange={set("port")} style={{ width: 110 }} InputLabelProps={{ shrink: true }} />
            <FormControlLabel control={<Switch color="primary" checked={!!f.secure} onChange={(e) => { const checked = e.target.checked; setF((cur) => ({ ...cur, secure: checked })); }} />} label="Conexão segura (SSL)" />
          </div>
        </>
      )}
      <TextField size="small" variant="outlined" label="Nome que aparece como remetente" value={f.fromName || ""} onChange={set("fromName")} fullWidth InputLabelProps={{ shrink: true }} />
      <TextField size="small" variant="outlined" label="Respostas vão para (opcional)" value={f.replyTo || ""} onChange={set("replyTo")} fullWidth placeholder="atendimento@mail.suaempresa.com.br" InputLabelProps={{ shrink: true }} />
      <SaveBar dirty={dirty} busy={busy} onSave={save} onDiscard={() => { setF(savedF); setPass(""); setKey(""); setInbound(""); }}
        note={ready ? (resend ? "Chave e remetente salvos." : "Senha salva.") : resend ? "Falta a chave ou o remetente." : "Falta a senha de app."}>
        <Button variant="outlined" onClick={test} disabled={busy || !ready || dirty}>Enviar e-mail de teste para mim</Button>
      </SaveBar>
    </SetCard>
  );
};

// the e-mails the system sends: what each is for, when it goes out, and how it looks (with example data)
export const EmailModels = () => {
  const classes = useStyles();
  const [list, setList] = useState(null);
  const [key, setKey] = useState("");
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/mail/templates").then(({ data }) => { setList(data); if (data[0]) setKey(data[0].key); }).catch(toastError); }, []);
  useEffect(() => { if (!key) return; setView(null); api.get(`/mail/templates/${key}/preview`).then(({ data }) => setView(data)).catch(toastError); }, [key]);
  if (!list) return null;
  const current = list.find((t) => t.key === key);
  const send = async () => {
    setBusy(true);
    try { const { data } = await api.post(`/mail/templates/${key}/test`, {}); toast.success(`Exemplo enviado para ${data.to}.`); } catch (e) { toastError(e); }
    setBusy(false);
  };
  return (
    <SetCard>
      <Fold label="Ver os e-mails que o sistema envia">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
        <div style={{ display: "grid", gap: 6, alignContent: "start" }}>
          {list.map((t) => (
            <button key={t.key} type="button" onClick={() => setKey(t.key)}
              style={{ textAlign: "left", cursor: "pointer", padding: "10px 12px", borderRadius: 10, border: `1px solid ${t.key === key ? "var(--brand)" : "var(--line-strong)"}`, background: t.key === key ? "var(--brand-soft)" : "transparent", color: "inherit", font: "inherit" }}>
              <div style={{ fontWeight: 600 }}>{t.title}</div>
              <div style={{ fontSize: 12, opacity: 0.7 }}>{t.audience} · {t.automatic ? "automático" : "manual"}</div>
            </button>
          ))}
        </div>
        <div style={{ minWidth: 0 }}>
          {current && <>
            <div style={{ fontWeight: 600 }}>{view ? view.subject : current.subject}</div>
            <div className={classes.hint} style={{ marginBottom: 8 }}>{current.trigger}</div>
            <div className={classes.row} style={{ marginBottom: 8 }}>
              <Button variant="outlined" size="small" onClick={send} disabled={busy}>Enviar este exemplo para mim</Button>
            </div>
            <iframe title="Prévia do e-mail" sandbox="" srcDoc={view ? view.html : ""} style={{ width: "100%", height: 560, border: "1px solid var(--line-strong)", borderRadius: 10, background: "var(--surface-3)" }} />
          </>}
        </div>
      </div>
      </Fold>
    </SetCard>
  );
};

// every screen that failed to draw in someone's browser. "Resumo" groups the same failure (screen + message) with how often,
// how many people and which versions of the code; "Registros" lists each one with the code shown on that person's screen.
// the date of a failure in the timezone of the system (Rondônia), not the one of whoever has the browser open, and how long ago
const errWhen = (v) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  const at = new Intl.DateTimeFormat("pt-BR", { timeZone: appTz(), day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d).replace(",", " às");
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  const ago = min < 1 ? "agora" : min < 60 ? `há ${min} min` : min < 1440 ? `há ${Math.floor(min / 60)} h` : `há ${Math.floor(min / 1440)} d`;
  return `${at} (${ago})`;
};

export const ErrosDeTela = () => {
  const classes = useStyles();
  const [view, setView] = useState("resumo");
  const [days, setDays] = useState(30);
  const [onlyCurrent, setOnlyCurrent] = useState(true);
  const [groups, setGroups] = useState(null);
  const [rows, setRows] = useState(null);
  const [code, setCode] = useState("");

  const loadGroups = useCallback(() => {
    api.get("/client-errors/summary", { params: { days } }).then(({ data }) => setGroups(Array.isArray(data) ? data : [])).catch((e) => { setGroups([]); toastError(e); });
  }, [days]);
  const loadRows = useCallback(() => {
    api.get("/client-errors", { params: code.trim() ? { code: code.trim() } : {} }).then(({ data }) => setRows(Array.isArray(data) ? data : [])).catch((e) => { setRows([]); toastError(e); });
  }, [code]);
  useEffect(() => { if (view === "resumo") loadGroups(); else loadRows(); }, [view, loadGroups, loadRows]);

  const clear = async () => {
    if (!(await confirmDialog({ title: "Apagar os registros de erro de tela?", message: "Todos os registros saem da lista.", confirmText: "Apagar", tone: "danger" }))) return;
    try { await api.delete("/client-errors"); setRows([]); setGroups([]); toast.success("Registros apagados"); } catch (e) { toastError(e); }
  };
  const mark = async (g, resolved) => {
    try { await api.put("/client-errors/resolve", { route: g.route, message: g.message, resolved }); loadGroups(); } catch (e) { toastError(e); }
  };
  // the failure happened on the version of the code that is open here, only on older ones, or on one that did not say
  const kind = (g) => ((g.builds || []).length === 0 ? "unknown" : g.builds.includes(BUILD) ? "current" : "old");
  // a record without a version is from before the versions were recorded: always an old code
  const isOld = (g) => kind(g) !== "current";
  const shown = (groups || []).filter((g) => !onlyCurrent || !isOld(g));

  const tag = (text, tone) => <span className="v2-chip" data-tone={tone}>{text}</span>;

  return (
    <SetCard>
      <div className={classes.row}>
        <Button variant={view === "resumo" ? "contained" : "outlined"} color="primary" onClick={() => setView("resumo")}>Resumo</Button>
        <Button variant={view === "registros" ? "contained" : "outlined"} color="primary" onClick={() => setView("registros")}>Registros</Button>
        <span style={{ flex: 1 }} />
        <Button variant="outlined" color="secondary" startIcon={<Trash2 size={15} />} onClick={clear}>Limpar</Button>
      </div>

      {view === "resumo" ? (
        <>
          <div className={classes.row}>
            <TextField select size="small" variant="outlined" label="Período" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 150 }} SelectProps={{ native: true }}>
              <option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option>
            </TextField>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14 }}>
              <input type="checkbox" checked={onlyCurrent} onChange={(e) => setOnlyCurrent(e.target.checked)} style={{ appearance: "auto" }} />
              Esconder o que só aconteceu em versões antigas
            </label>
          </div>
          <div className={classes.hint}>Uma aba aberta antes de uma atualização continua com o código velho: um erro que só aparece em versões antigas já foi corrigido, basta atualizar a página. Versão atual desta tela: <b style={{ fontFamily: "monospace" }}>{BUILD}</b>.</div>
          {groups === null && <Loading />}
          {groups && shown.length === 0 && <Typography className={classes.hint}>{groups.length ? "Nada na versão atual. Desmarque o filtro para ver as versões antigas." : "Nenhum erro registrado nesse período."}</Typography>}
          {shown.map((g) => {
            const k = kind(g);
            return (
              <div key={`${g.route}|${g.message}`} style={{ borderTop: "1px solid var(--line)", paddingTop: 10, opacity: g.resolved ? 0.6 : 1 }}>
                <div className={classes.row}>
                  <b style={{ fontFamily: "monospace" }}>{g.route || "(sem tela)"}</b>
                  {g.resolved ? tag("Corrigido", "won") : k === "current" ? tag("Versão atual", "warn") : k === "old" ? tag("Só versão antiga", "muted") : tag("Antes do registro de versões", "muted")}
                  <span className={classes.hint}>{g.n} {g.n === 1 ? "vez" : "vezes"} · {g.users} {g.users === 1 ? "pessoa" : "pessoas"} · última em {errWhen(g.lastAt)}</span>
                  <span style={{ flex: 1 }} />
                  <Button size="small" variant="outlined" onClick={() => mark(g, !g.resolved)}>{g.resolved ? "Reabrir" : "Marcar como corrigido"}</Button>
                </div>
                <div style={{ fontSize: 13.5, marginTop: 2, overflowWrap: "anywhere" }}>{g.message}</div>
                <div className={classes.hint}>Código mais recente: <b style={{ fontFamily: "monospace" }}>{g.code}</b>{(g.builds || []).length ? ` · versões: ${g.builds.join(", ")}` : ""}</div>
              </div>
            );
          })}
        </>
      ) : (
        <>
          <div className={classes.row}>
            <TextField size="small" variant="outlined" label="Código do erro" value={code} onChange={(e) => setCode(e.target.value)} style={{ width: 180 }} />
            <Button variant="outlined" onClick={loadRows}>Buscar</Button>
          </div>
          <div className={classes.hint}>O código aparece na tela de erro de quem teve o problema. Aqui ficam a tela, a mensagem e o trecho que falhou.</div>
          {rows === null && <Loading />}
          {rows && rows.length === 0 && <Typography className={classes.hint}>Nenhum erro registrado.</Typography>}
          {(rows || []).map((r) => (
            <div key={r.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}>
              <div className={classes.row}>
                <b style={{ fontFamily: "monospace" }}>{r.code}</b>
                <span className={classes.hint}>{errWhen(r.createdAt)} · {r.route} · usuário {r.userId || "-"} ({r.role || "-"}){r.build ? ` · versão ${r.build}` : ""}</span>
              </div>
              <div style={{ fontSize: 13.5, marginTop: 2, overflowWrap: "anywhere" }}>{r.message}</div>
              <details>
                <summary className={classes.hint} style={{ cursor: "pointer" }}>Detalhes</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 11.5, overflowWrap: "anywhere", margin: "6px 0 0" }}>{`${r.stack || ""}\n${r.components || ""}\n${r.userAgent || ""}`}</pre>
              </details>
            </div>
          ))}
        </>
      )}
    </SetCard>
  );
};

