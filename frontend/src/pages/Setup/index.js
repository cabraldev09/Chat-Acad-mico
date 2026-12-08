import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useHistory, useLocation } from "react-router-dom";
import { Button, MenuItem, Paper, Step, StepButton, Stepper, TextField, makeStyles, useMediaQuery } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { i18n } from "../../translate/i18n";
import { CompanyForm } from "../SettingsHub/Company";
import { SetCard, Fields } from "../SettingsHub/ui";
import BrandLoader from "../../components/BrandLoader";
import { ErrorState } from "../../components/ui";
import { useCompany } from "../../context/Company/CompanyContext";
import { ROLES, parseTeamCsv } from "./invites";
import ActivateDialog from "../../components/StarterPack/ActivateDialog";

// Assistente de implantação (administrator): a new installation goes from empty to ready in five steps the client does alone. Each step
// is done when its data exist (GET /setup/status), so the person can leave and come back; Configurações → Prontidão do sistema shows the
// same, with what is left. The WhatsApp step uses the screen Conexões, where the choice of the history of each QR number is made.
const STEPS = [
  { key: "company", label: "Empresa" },
  { key: "polos", label: "Polos" },
  { key: "team", label: "Funcionários" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "ai", label: "IA" },
];

const useStyles = makeStyles((theme) => ({
  page: { flex: 1, overflowY: "auto", padding: theme.spacing(3), display: "grid", gap: theme.spacing(2), alignContent: "start", maxWidth: 980, width: "100%", margin: "0 auto", [theme.breakpoints.down("xs")]: { padding: theme.spacing(1.5) } },
  head: { display: "grid", gap: 4 },
  title: { fontSize: 22, fontWeight: 700, margin: 0 },
  sub: { color: theme.palette.text.secondary, fontSize: 14, margin: 0, lineHeight: 1.5 },
  stepper: { borderRadius: 16, padding: theme.spacing(1, 0), background: "transparent" },
  list: { display: "grid", gap: 6, margin: 0, padding: 0, listStyle: "none" },
  item: { display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", padding: theme.spacing(1, 1.25), borderRadius: 10, border: `1px solid ${theme.palette.divider}`, fontSize: 14, minWidth: 0 },
  muted: { color: theme.palette.text.secondary, fontSize: 13 },
  row: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" },
  nav: { display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  link: { wordBreak: "break-all", fontSize: 12.5, padding: theme.spacing(0.75, 1), borderRadius: 8, background: theme.palette.action.hover },
}));

const Done = ({ ok }) => <span style={{ color: ok ? "var(--c-won)" : "var(--c-warn)", fontWeight: 600, fontSize: 13 }}>{ok ? "Feito" : "Falta"}</span>;

// ------------------------------------------------------------------ step 1: the company and the institutions it sells
const Institutions = ({ status, reload }) => {
  const c = useStyles();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(null);
  const add = async () => {
    if (name.trim().length < 2) return;
    try { await api.post("/institutions", { name: name.trim(), active: true }); setName(""); await reload(); toast.success("Instituição incluída."); } catch (err) { toastError(err); }
  };
  const rename = async () => {
    if (!editing || editing.name.trim().length < 2) return;
    try { await api.put(`/institutions/${editing.id}`, { name: editing.name.trim() }); setEditing(null); await reload(); toast.success("Nome salvo."); } catch (err) { toastError(err); }
  };
  return (
    <SetCard title="Instituições que você vende" sub="As universidades ou escolas cujos cursos a sua equipe vende. A principal vale para tudo que não disser outra.">
      <ul className={c.list}>
        {status.institutions.map((i) => (
          <li key={i.id} className={c.item}>
            {editing && editing.id === i.id ? (
              <span className={c.row} style={{ flex: 1 }}>
                <TextField size="small" variant="outlined" value={editing.name} onChange={(e) => { const v = e.target.value; setEditing((x) => ({ ...x, name: v })); }} inputProps={{ maxLength: 80, "aria-label": "Nome da instituição" }} style={{ flex: 1, minWidth: 180 }} />
                <Button variant="contained" color="primary" onClick={rename}>Salvar</Button>
                <Button onClick={() => setEditing(null)}>Cancelar</Button>
              </span>
            ) : (
              <>
                <span>{i.name}{i.isDefault ? <span className={c.muted}> · principal</span> : null}</span>
                <Button size="small" onClick={() => setEditing({ id: i.id, name: i.name })}>Renomear</Button>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className={c.row}>
        <TextField size="small" variant="outlined" label="Outra instituição" value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 80 }} style={{ flex: 1, minWidth: 200 }} />
        <Button variant="outlined" onClick={add} disabled={name.trim().length < 2}>Incluir</Button>
      </div>
    </SetCard>
  );
};

// ------------------------------------------------------------------ step 2: polos
// each polo with its name, city/UF and the code of the SIAA (optional, only digits, one per polo). With no polo yet, the person may leave it
// for later: "Comece aqui" keeps asking
const Polos = ({ polos, siaa, reload, onLater }) => {
  const c = useStyles();
  const [f, setF] = useState({ name: "", city: "", state: "", siaaCode: "" });
  const add = async () => {
    try { await api.post("/polos", { name: f.name.trim(), city: f.city.trim() || null, state: f.state.trim() || null, ...(f.siaaCode ? { siaaCode: f.siaaCode } : {}) }); setF({ name: "", city: "", state: "", siaaCode: "" }); await reload(); toast.success("Polo cadastrado."); } catch (err) { toastError(err); }
  };
  const codes = (siaa && siaa.codes) || {};
  const pending = (p) => !!(siaa && siaa.on && p.active !== false && !codes[p.id]);
  return (
    <SetCard title="Polos" sub="Cada polo recebe os leads da sua região e tem a sua meta, com os dados separados dos outros polos. Cadastre pelo menos um.">
      {polos.length > 0 && (
        <ul className={c.list}>
          {polos.map((p) => (
            <li key={p.id} className={c.item}>
              <span>{p.name}</span>
              <span className={c.muted}>
                {[[p.city, p.state].filter(Boolean).join(" - "), codes[p.id] ? `SIAA ${codes[p.id]}` : ""].filter(Boolean).join(" · ")}
                {pending(p) ? <span style={{ color: "var(--ink-warn)", fontWeight: 600 }}> · falta o código SIAA</span> : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {polos.some(pending) && <div className={c.muted}>Informe os que faltam em <RouterLink to="/configuracoes?secao=boletos">Configurações › Boletos dos alunos</RouterLink>.</div>}
      <Fields>
        <TextField id="polo-nome" size="small" variant="outlined" label="Nome do polo" value={f.name} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, name: v })); }} inputProps={{ maxLength: 80 }} />
        <TextField id="polo-cidade" size="small" variant="outlined" label="Cidade" value={f.city} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, city: v })); }} inputProps={{ maxLength: 80 }} />
        <TextField id="polo-uf" size="small" variant="outlined" label="UF" value={f.state} onChange={(e) => { const v = e.target.value.toUpperCase(); setF((x) => ({ ...x, state: v })); }} inputProps={{ maxLength: 2 }} placeholder="SP" />
        <TextField id="polo-siaa" size="small" variant="outlined" label="Código no SIAA (opcional)" value={f.siaaCode} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 10); setF((x) => ({ ...x, siaaCode: v })); }} inputProps={{ maxLength: 10, inputMode: "numeric" }} />
      </Fields>
      <div className={c.row}>
        <Button variant="contained" color="primary" onClick={add} disabled={f.name.trim().length < 2}>Cadastrar polo</Button>
        {onLater && <Button onClick={onLater}>Fazer depois</Button>}
        <Button component={RouterLink} to="/crm/metas-polos">Definir as metas dos polos</Button>
      </div>
    </SetCard>
  );
};

// ------------------------------------------------------------------ step 3: the team (one by one, or a spreadsheet)
const Team = ({ polos, status, reload }) => {
  const c = useStyles();
  const [f, setF] = useState({ name: "", email: "", role: "consultor", poloId: "" });
  const [sent, setSent] = useState([]);
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  // why the server refused a line of the spreadsheet (by the text of the line: changing the line clears it)
  const [refused, setRefused] = useState({});
  const rows = useMemo(() => parseTeamCsv(csv, polos).map((r) => (refused[r.raw] ? { ...r, refused: refused[r.raw] } : r)), [csv, polos, refused]);
  const ready = rows.filter((x) => !x.problems.length && !x.refused);
  const invite = async (body) => {
    const { data } = await api.post("/invites", { ...body, poloId: body.poloId || null });
    setSent((list) => [{ ...data }, ...list]);
    return data;
  };
  const one = async () => {
    setBusy(true);
    try { await invite(f); setF({ name: "", email: "", role: f.role, poloId: f.poloId }); await reload(); toast.success("Convite criado."); } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  // the lines invited leave the box; the others stay, each with the reason (to fix and invite again)
  const reasonOf = (err) => {
    const code = err && err.response && err.response.data && (err.response.data.error || err.response.data.message);
    return code && i18n.exists(`backendErrors.${code}`) ? i18n.t(`backendErrors.${code}`) : "não foi possível convidar.";
  };
  const many = async () => {
    setBusy(true);
    let ok = 0;
    const invited = new Set();
    const why = {};
    for (const r of ready) {
      // eslint-disable-next-line no-await-in-loop
      try { await invite(r); ok += 1; invited.add(r.raw); } catch (err) { why[r.raw] = reasonOf(err); }
    }
    setBusy(false);
    const left = rows.filter((r) => !invited.has(r.raw));
    setRefused((prev) => ({ ...prev, ...why }));
    setCsv(left.map((r) => r.raw).join("\n"));
    await reload();
    if (ok) toast.success(`${ok} convite(s) criado(s).`);
    if (left.length) toast.warning(`${left.length} linha(s) não convidada(s): o motivo de cada uma está na caixa.`);
  };
  const copy = (link) => { try { navigator.clipboard.writeText(link); toast.success("Link copiado."); } catch (e) { /* the link stays on the screen */ } };
  return (
    <>
      <SetCard title="Convidar uma pessoa" sub="A pessoa recebe um link de uso único, válido por 7 dias, e cria a própria senha. Sem e-mail configurado, copie o link e envie você mesmo.">
        <Fields>
          <TextField id="convite-nome" size="small" variant="outlined" label="Nome" value={f.name} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, name: v })); }} inputProps={{ maxLength: 80 }} />
          <TextField id="convite-email" size="small" variant="outlined" label="E-mail" type="email" value={f.email} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, email: v })); }} inputProps={{ maxLength: 120 }} />
          <TextField select size="small" variant="outlined" label="Perfil" value={f.role} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, role: v })); }}>
            {ROLES.map((r) => <MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>)}
          </TextField>
          <TextField select size="small" variant="outlined" label="Polo" value={f.poloId} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, poloId: v })); }} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
            <MenuItem value="">Sem polo</MenuItem>
            {polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
          </TextField>
        </Fields>
        <div className={c.row}><Button variant="contained" color="primary" onClick={one} disabled={busy || f.name.trim().length < 2 || !f.email.includes("@")}>Convidar</Button><span className={c.muted}>{status.team.total} pessoa(s) na equipe{status.team.invited ? `, ${status.team.invited} ainda sem criar a senha` : ""}.</span></div>
      </SetCard>
      <SetCard title="Convidar pela planilha" sub="Cole uma linha por pessoa: Nome; E-mail; Perfil; Polo. O perfil pode ser Coordenação, Consultor, Tutor, Acadêmico, Relacionamento ou Administrador.">
        <TextField multiline minRows={4} variant="outlined" value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={"Nome;E-mail;Perfil;Polo\nAna Lima;ana@suaempresa.com.br;Consultor;Centro"} inputProps={{ "aria-label": "Planilha da equipe" }} />
        {rows.length > 0 && (
          <ul className={c.list}>
            {rows.map((r) => <li key={r.line} className={c.item}><span>{r.name || "—"} · {r.email || "—"}</span><span className={c.muted} style={{ color: r.problems.length || r.refused ? "var(--c-lost)" : undefined }}>{r.problems.length ? `Corrija: ${r.problems.join(", ")}` : r.refused ? `Não convidado: ${r.refused}` : "Pronto para convidar"}</span></li>)}
          </ul>
        )}
        <div className={c.row}><Button variant="outlined" onClick={many} disabled={busy || !ready.length}>Convidar {ready.length || ""} da planilha</Button></div>
      </SetCard>
      {sent.length > 0 && (
        <SetCard title="Convites criados agora" sub="Cada link vale uma vez, por 7 dias. Ele só aparece aqui: copie antes de sair da tela.">
          <ul className={c.list}>
            {sent.map((s) => (
              <li key={s.userId} className={c.item} style={{ display: "grid", gap: 6 }}>
                <span><b>{s.name}</b> · {s.email} {s.mailed ? <span className={c.muted}>· enviado por e-mail</span> : <span className={c.muted}>· envie o link você mesmo</span>}</span>
                <span className={c.row}><code className={c.link}>{s.link}</code><Button size="small" onClick={() => copy(s.link)}>Copiar</Button></span>
              </li>
            ))}
          </ul>
        </SetCard>
      )}
    </>
  );
};

// ------------------------------------------------------------------ step 4: WhatsApp (the screen Conexões)
const Whatsapp = ({ status }) => {
  const c = useStyles();
  return (
    <SetCard title="WhatsApp e outros canais" sub="Conecte o número oficial (API da Meta) e, se quiser, o WhatsApp de cada consultor pelo QR. Ao conectar um número pelo QR, você escolhe se ele traz só as mensagens novas ou também o histórico.">
      {status.connections.length > 0 ? (
        <ul className={c.list}>
          {status.connections.map((w) => <li key={w.id} className={c.item}><span>{w.name}</span><span className={c.muted}>{w.channel === "whatsapp_cloud" ? "Oficial" : w.channel === "whatsapp" ? "QR" : w.channel} · {w.status === "CONNECTED" ? "conectado" : "desconectado"}</span></li>)}
        </ul>
      ) : <span className={c.muted}>Nenhuma conexão ainda.</span>}
      <div className={c.row}><Button variant="contained" color="primary" component={RouterLink} to="/connections">Abrir Conexões</Button></div>
    </SetCard>
  );
};

// ------------------------------------------------------------------ step 5: the AI (optional)
// the tone written into the agent (the consultative one is the template's own, kept as it is)
const TONES = {
  formal: "Formal e respeitoso, com frases completas e tratamento por “você”. Claro e direto, sem gírias nem emoji.",
  descontraido: "Leve e próximo, como uma conversa entre conhecidos, sem perder a educação. Frases curtas, sem gírias pesadas nem emoji.",
};
const Ai = ({ status, reload }) => {
  const c = useStyles();
  const [f, setF] = useState({ assistantName: "", tone: "consultivo" });
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try { await api.post("/ai-agents/from-template", { template: "graduacao_comercial", name: "Comercial", assistantName: f.assistantName.trim() || undefined, tone: TONES[f.tone] || undefined }); await reload(); toast.success("Agente comercial criado. Revise o texto e a base de conhecimento em Agentes de IA."); } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  // turning on is "Ativar" (the number, the published script and the switch in one step); turning off is the switch alone
  const [activating, setActivating] = useState(null);
  const toggle = async (a) => {
    if (!a.active) { setActivating({ kind: "agent", id: a.id, name: a.name }); return; }
    try { await api.put(`/ai-agents/${a.id}`, { active: false }); await reload(); } catch (err) { toastError(err); }
  };
  // the agents of the ready pack do not stand for the commercial agent: it is still offered while only they exist
  const own = status.ai.agents.filter((a) => !a.starter);
  return (
    <SetCard title="Agente de IA (opcional)" sub="O agente atende os leads a qualquer hora, tira as dúvidas dos cursos e passa para o consultor na hora da proposta. Você pode deixar desligado.">
      {!status.ai.key && <span className={c.muted} style={{ color: "var(--c-warn)" }}>Sem chave de IA, o agente não responde. Cadastre em Agentes de IA → Chaves.</span>}
      <ActivateDialog item={activating} onClose={() => setActivating(null)} onDone={async () => { setActivating(null); await reload(); }} />
      {status.ai.agents.length > 0 && (
        <ul className={c.list}>
          {status.ai.agents.map((a) => <li key={a.id} className={c.item}><span>{a.name}</span><span className={c.row}><span className={c.muted}>{a.active ? "ligado" : "desligado"}</span><Button size="small" onClick={() => toggle(a)}>{a.active ? "Desligar" : "Ativar"}</Button></span></li>)}
        </ul>
      )}
      {!own.length && (
        <Fields>
          <TextField size="small" variant="outlined" label="Nome do assistente (opcional)" value={f.assistantName} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, assistantName: v })); }} inputProps={{ maxLength: 40 }} placeholder="Ex.: Ana" />
          <TextField select size="small" variant="outlined" label="Tom de voz" value={f.tone} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, tone: v })); }}>
            <MenuItem value="consultivo">Consultivo (recomendado)</MenuItem>
            <MenuItem value="formal">Formal</MenuItem>
            <MenuItem value="descontraido">Descontraído</MenuItem>
          </TextField>
        </Fields>
      )}
      <div className={c.row}>
        {!own.length && <Button variant="contained" color="primary" onClick={create} disabled={busy}>Criar o agente comercial</Button>}
        <Button component={RouterLink} to="/ai-agents">Base de conhecimento e chaves</Button>
      </div>
    </SetCard>
  );
};

const Setup = () => {
  const c = useStyles();
  const history = useHistory();
  const asked = new URLSearchParams(useLocation().search).get("passo");
  const { reload: reloadCompany } = useCompany();
  const phone = useMediaQuery("(max-width:600px)");
  const [status, setStatus] = useState(null);
  const [polos, setPolos] = useState([]);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);

  const reload = useCallback(async () => {
    try {
      const [{ data }, p] = await Promise.all([api.get("/setup/status"), api.get("/polos")]);
      setStatus(data);
      setPolos(Array.isArray(p.data) ? p.data : (p.data && p.data.polos) || []);
      setFailed(false);
      return data;
    } catch (err) { toastError(err); setFailed(true); return null; }
  }, []);
  // the step of the address (the first access of the administrator asks for Polos), else the first one still missing
  useEffect(() => { reload().then((d) => { if (d) setActive(STEPS.some((s) => s.key === asked) ? STEPS.findIndex((s) => s.key === asked) : Math.max(0, STEPS.findIndex((s) => !d.steps[s.key]))); }); }, [reload, asked]);
  const later = async () => {
    try { await api.put("/me/preferences", { polosSetupLater: true }); history.push("/tickets"); } catch (err) { toastError(err); }
  };

  if (failed && !status) return <div className={c.page}><SetCard title="Assistente de implantação"><ErrorState compact title="Não foi possível carregar o assistente." onRetry={reload} /></SetCard></div>;
  if (!status) return <div className={c.page}><SetCard title="Assistente de implantação"><BrandLoader size={28} /></SetCard></div>;

  const step = STEPS[active].key;
  return (
    <div className={c.page}>
      <div className={c.head}>
        <h1 className={c.title}>Assistente de implantação</h1>
        <p className={c.sub}>Cinco passos para a sua equipe começar. Você pode sair e voltar quando quiser: o que já foi feito fica salvo. {status.ready ? "O sistema já está pronto para a equipe usar." : "Faltam passos obrigatórios."}</p>
      </div>
      <Paper variant="outlined" className={c.stepper}>
        <Stepper nonLinear activeStep={active} alternativeLabel={!phone} orientation={phone ? "vertical" : "horizontal"} style={{ background: "transparent" }}>
          {STEPS.map((s, i) => (
            <Step key={s.key} completed={!!status.steps[s.key]}>
              <StepButton onClick={() => setActive(i)} optional={s.key === "ai" ? <span className={c.muted}>Opcional</span> : <Done ok={!!status.steps[s.key]} />}>{s.label}</StepButton>
            </Step>
          ))}
        </Stepper>
      </Paper>

      {step === "company" && (<><CompanyForm compact onSaved={async () => { await reloadCompany(); await reload(); }} /><Institutions status={status} reload={reload} /></>)}
      {step === "polos" && <Polos polos={polos} siaa={status.siaa} reload={reload} onLater={status.steps.polos ? null : later} />}
      {step === "team" && <Team polos={polos} status={status} reload={reload} />}
      {step === "whatsapp" && <Whatsapp status={status} />}
      {step === "ai" && <Ai status={status} reload={reload} />}

      <div className={c.nav}>
        <Button disabled={active === 0} onClick={() => setActive((a) => a - 1)}>Voltar</Button>
        <span className={c.row}>
          <Button onClick={() => history.push("/configuracoes?secao=prontidao")}>Ver a prontidão do sistema</Button>
          {active < STEPS.length - 1
            ? <Button variant="contained" color="primary" onClick={() => setActive((a) => a + 1)}>Próximo passo</Button>
            : <Button variant="contained" color="primary" onClick={() => history.push("/tickets")} disabled={!status.ready}>Concluir</Button>}
        </span>
      </div>
    </div>
  );
};

export default Setup;
