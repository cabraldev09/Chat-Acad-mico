import React, { useCallback, useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { makeStyles } from "@material-ui/core";
import { ArrowRight, CheckCircle2, Circle, RefreshCw } from "lucide-react";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import { ErrorState } from "../../components/ui";
import BrandLoader from "../../components/BrandLoader";
import SiaaCodesNotice from "../../components/SiaaCodesNotice";

// Comece aqui: the path of a manager to put the enrollment operation to work, from the company to the first enrollment. Each step marks
// itself when its data exist (the server only counts); the button goes straight to where it is done.
export const PHASES = [
  { n: 1, title: "Preparar a instituição", text: "O que o lead vê: a marca, onde estudar, os cursos e a proposta." },
  { n: 2, title: "Montar a equipe", text: "Quem atende e por quais etapas o lead passa até a matrícula." },
  { n: 3, title: "Ligar os canais", text: "Por onde as conversas chegam e quem responde primeiro." },
  { n: 4, title: "Primeiros resultados", text: "O funil começa a encher e a primeira matrícula fecha a trilha." },
];
// the texts and the place of each step (the server gives only whether it is done and how many there are)
export const STEPS = {
  empresa: { label: "Empresa e marca", text: "Nome, logo, cores e fuso que aparecem para a equipe e para os leads.", to: "/configuracoes?secao=empresa", button: "Abrir Empresa", unit: null, adminOnly: true },
  polos: { label: "Polos e equipes", text: "Os polos, as cidades que cada um atende e quem trabalha em cada um.", to: "/configuracoes?secao=polos", button: "Abrir Polos", unit: ["polo", "polos"] },
  cursos: { label: "Cursos e valores", text: "O catálogo que a equipe e a IA usam para responder e montar a proposta.", to: "/configuracoes?secao=cursos", button: "Abrir Cursos", unit: ["curso", "cursos"] },
  propostas: { label: "Modelo de proposta", text: "Bolsa, parcelas e textos da proposta enviada ao lead.", to: "/configuracoes?secao=propostas", button: "Abrir Modelos", unit: ["modelo", "modelos"] },
  equipe: { label: "Convidar a equipe", text: "Consultores, tutores e coordenação, cada um com o seu perfil.", to: "/configuracoes?secao=usuarios", button: "Abrir Usuários", unit: ["pessoa", "pessoas"] },
  funil: { label: "Etapas do funil", text: "As colunas do funil, com uma etapa de matrícula (ganho) e uma de perda.", to: "/configuracoes?secao=etapas", button: "Abrir Etapas", unit: ["etapa de ganho ou perda", "etapas de ganho e perda"] },
  canal: { label: "Conectar um número ou canal", text: "WhatsApp, Instagram ou Telegram conectado para receber as conversas.", to: "/connections", button: "Abrir Conexões", unit: ["canal conectado", "canais conectados"] },
  agente: { label: "Agente de IA atendendo", text: "Um agente ativo, com a chave da IA salva, responde o lead na hora.", to: "/ai-agents", button: "Abrir Agentes", unit: ["agente ativo", "agentes ativos"] },
  fluxo: { label: "Um fluxo publicado", text: "Boas-vindas, perguntas e encaminhamento automáticos.", to: "/chatbot", button: "Abrir Fluxos", unit: ["fluxo publicado", "fluxos publicados"] },
  lead: { label: "Primeiro lead no funil", text: "Chega sozinho pela conversa, pelo formulário ou cadastrado pela equipe.", to: "/crm", button: "Abrir Funil", unit: ["lead", "leads"] },
  campanha: { label: "Primeira campanha", text: "Uma mensagem para uma lista de contatos, com o modelo aprovado.", to: "/campaigns", button: "Abrir Campanhas", unit: ["campanha", "campanhas"] },
  matricula: { label: "Primeira matrícula", text: "Um lead chega à etapa de ganho: a operação está rodando.", to: "/crm/matriculas", button: "Abrir Matrículas", unit: ["matrícula", "matrículas"] },
};

const useStyles = makeStyles((theme) => ({
  page: { flex: 1, overflowY: "auto", padding: theme.spacing(3), display: "grid", gap: theme.spacing(2), alignContent: "start", maxWidth: 980, width: "100%", margin: "0 auto", boxSizing: "border-box", [theme.breakpoints.down("xs")]: { padding: theme.spacing(1.5) } },
  card: { border: "1px solid var(--line-strong)", borderRadius: 12, background: "var(--surface)", padding: 16, boxShadow: "var(--shadow-card)", minWidth: 0 },
  head: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" },
  title: { fontSize: 22, fontWeight: 700, margin: 0 },
  sub: { fontSize: 13, color: "var(--text-2)", margin: 0 },
  btn: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, height: 34, boxSizing: "border-box", border: "1px solid var(--line-strong)", background: "var(--surface)", borderRadius: 8, padding: "0 12px", font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "inherit", textDecoration: "none", whiteSpace: "nowrap", flex: "none" },
  link: { color: "var(--accent)" },
  bar: { height: 8, borderRadius: 999, background: "var(--surface-2)", overflow: "hidden" },
  phase: { display: "grid", gap: 8 },
  phaseHead: { display: "flex", alignItems: "center", gap: 10, minWidth: 0 },
  num: { width: 28, height: 28, borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13, flex: "none", border: "1px solid var(--line-strong)", background: "var(--surface)" },
  numNext: { background: "var(--accent)", borderColor: "var(--accent)", color: "#fff" },
  numDone: { background: "#15803d", borderColor: "#15803d", color: "#fff" },
  next: { fontSize: 11.5, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--accent)", marginLeft: 4 },
  step: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "12px 14px" },
  stepText: { minWidth: 0, flex: "1 1 240px" },
  label: { fontWeight: 600, fontSize: 14 },
  muted: { fontSize: 13, color: "var(--text-2)", overflowWrap: "anywhere" },
  tag: { fontSize: 11.5, fontWeight: 600, color: "#b45309", border: "1px solid currentColor", borderRadius: 999, padding: "1px 8px", marginLeft: 8, whiteSpace: "nowrap" },
  doneCount: { fontSize: 12.5, color: "#15803d", fontWeight: 600, whiteSpace: "nowrap" },
}));

const plural = (unit, count) => (unit ? `${count} ${count === 1 ? unit[0] : unit[1]}` : "Feito");

const GettingStarted = () => {
  const c = useStyles();
  const { user } = useContext(AuthContext);
  const admin = isStrictAdmin(user);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      const [{ data: d }, { data: prefs }] = await Promise.all([api.get("/system/getting-started"), api.get("/me/preferences").catch(() => ({ data: {} }))]);
      setData(d);
      setHidden(!!(prefs && prefs.gettingStartedHidden));
    } catch (err) { setFailed(true); toastError(err); }
    setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  // solved on another screen: marked when the person comes back
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, [load]);

  const setInMenu = async (hide) => {
    try {
      await api.put("/me/preferences", { gettingStartedHidden: hide });
      setHidden(hide);
      toast.success(hide ? "Comece aqui saiu do menu. Esta tela continua no endereço /comece-aqui." : "Comece aqui voltou ao menu.");
      try { window.dispatchEvent(new Event("getting-started:changed")); } catch (e) { /* old browser */ }
    } catch (err) { toastError(err); }
  };

  if (!data && failed) return <div className={c.page}><ErrorState title="Não foi possível carregar os primeiros passos." text="Nada foi alterado. Tente de novo." onRetry={load} /></div>;
  if (!data) return <div className={c.page}><BrandLoader size={28} /></div>;

  const steps = (data.steps || []).filter((s) => STEPS[s.key]);
  const done = steps.filter((s) => s.ok).length;
  const share = steps.length ? Math.round((done / steps.length) * 100) : 100;
  const finished = done === steps.length;
  const nextPhase = (PHASES.find((p) => steps.some((s) => s.phase === p.n && !s.ok)) || {}).n;
  const missing = steps.filter((s) => s.level === "required" && !s.ok).length;

  return (
    <div className={c.page}>
      <SiaaCodesNotice missing={data.siaaMissing} />
      <div className={c.card} style={{ display: "grid", gap: 12 }}>
        <div className={c.head}>
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <h1 className={c.title}>Comece aqui</h1>
            <p className={c.sub}>
              {finished ? "Todos os passos feitos: a operação de matrícula está rodando." : `${done} de ${steps.length} passos feitos. ${missing ? `Faltam ${missing} obrigatório${missing === 1 ? "" : "s"}.` : "Os obrigatórios estão feitos."} Cada passo marca sozinho quando é feito.`}
            </p>
          </div>
          <button type="button" className={c.btn} onClick={load} disabled={busy}><RefreshCw size={14} className={busy ? "ui-spin" : undefined} /> Conferir de novo</button>
        </div>
        <div className={c.bar} role="progressbar" aria-valuenow={share} aria-valuemin={0} aria-valuemax={100} aria-label="Passos feitos">
          <div style={{ width: `${share}%`, height: "100%", borderRadius: 999, background: finished ? "#15803d" : "var(--accent)", transition: "width .4s ease" }} />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className={c.muted} style={{ flex: "1 1 220px" }}>
            {hidden ? "Esta tela não aparece no menu lateral." : finished ? "Com tudo feito, a entrada sai do menu lateral." : "A entrada fica no topo do menu lateral até os passos serem feitos."}
          </span>
          {hidden
            ? <button type="button" className={c.btn} onClick={() => setInMenu(false)}>Mostrar no menu</button>
            : !finished && <button type="button" className={c.btn} onClick={() => setInMenu(true)}>Esconder do menu</button>}
        </div>
      </div>

      {PHASES.map((p) => {
        const list = steps.filter((s) => s.phase === p.n);
        if (!list.length) return null;
        const phaseDone = list.every((s) => s.ok);
        return (
          <section key={p.n} className={c.phase} aria-label={p.title}>
            <div className={c.phaseHead}>
              <span className={`${c.num} ${phaseDone ? c.numDone : p.n === nextPhase ? c.numNext : ""}`} aria-hidden="true">{phaseDone ? <CheckCircle2 size={16} /> : p.n}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{p.title}{p.n === nextPhase && <span className={c.next}>Próximo passo</span>}</div>
                <div className={c.muted}>{p.text}</div>
              </div>
            </div>
            {list.map((s) => {
              const def = STEPS[s.key];
              const canOpen = !def.adminOnly || admin;
              return (
                <div key={s.key} className={`${c.card} ${c.step}`} style={s.ok ? { opacity: 0.85 } : undefined} data-step={s.key}>
                  {s.ok ? <CheckCircle2 size={18} color="#15803d" style={{ flex: "none" }} aria-label="Feito" /> : <Circle size={18} color="var(--text-2)" style={{ flex: "none" }} aria-label="Pendente" />}
                  <div className={c.stepText}>
                    <div className={c.label}>{def.label}{s.level === "recommended" && !s.ok && <span className={c.tag}>Recomendado</span>}</div>
                    <div className={c.muted}>{def.text}{!canOpen && !s.ok ? " Quem resolve é a administração." : ""}</div>
                  </div>
                  {s.ok
                    ? <span className={c.doneCount}>{plural(def.unit, s.count)}</span>
                    : canOpen && <Link to={def.to} className={`${c.btn} ${c.link}`}>{def.button} <ArrowRight size={14} /></Link>}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
};

export default GettingStarted;
