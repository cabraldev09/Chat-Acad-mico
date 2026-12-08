import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useHistory, useLocation, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Button, Checkbox, CircularProgress, Drawer, FormControlLabel, MenuItem, Slider, Switch, TextField, makeStyles,
} from "@material-ui/core";
import {
  ArrowLeft, Ban, Hourglass, LineChart, Bell, BookOpen, Brain, Calculator, CalendarClock, Clock, Eye, FileText, History, Info, ListChecks, CheckCircle2, MapPin, MessageSquare, MoveRight, Pencil, Play, Plus, RotateCcw, Save, Search, Settings, StickyNote, Tag,
  Trash2, User, UserPlus, Users, Workflow, Wrench, X,
} from "lucide-react";
import useUiV2 from "../../hooks/useUiV2";
import AnalysesTab from "./AnalysesTab";
import TestTab from "./TestTab";
import { fetchAllUsers } from "../../utils/fetchAllUsers";
import { i18n } from "../../translate/i18n";

import MainContainer from "../../components/MainContainer";
import IconAction from "../../components/IconAction";
import { ErrorState } from "../../components/ui";
import { confirmDialog } from "../../components/ConfirmDialog";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import FunctionsTab from "./FunctionsTab";
import HistoryDialog from "./HistoryDialog";
import KbTab from "./KbTab";
import UsageTab from "./UsageTab";
import useIntro from "./useIntro";

export const INSTRUCTIONS_MAX = 15000;
const MAX_FOLLOW_UPS = 3;
// the thin line of the icons on this page (light weight)
const LINE = 1.5;

// the models offered in the list, with the reference price (US$ per million tokens, input / output; the same table as the server, Prices.ts)
export const MODEL_CHOICES = {
  anthropic: [
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", tier: "Econômico", price: [0.1, 0.5], hint: "Rápido e barato. Bom para a maioria dos atendimentos." },
    { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", tier: "Equilibrado", price: [2, 10], hint: "Entende melhor conversas longas e casos difíceis." },
    { id: "claude-opus-5-5", name: "Claude Opus 5.5", tier: "Avançado", price: [4, 20], hint: "O mais capaz, e o mais caro. Use só se precisar." },
  ],
  openai: [
    { id: "gpt-4o-mini", name: "GPT-4o mini", tier: "Econômico", price: [0.15, 0.6], hint: "Rápido e barato." },
    { id: "gpt-4.1-mini", name: "GPT-4.1 mini", tier: "Econômico", price: [0.4, 1.6], hint: "Segue melhor instruções longas." },
    { id: "gpt-5-mini", name: "GPT-5 mini", tier: "Equilibrado", price: [0.25, 2], hint: "Raciocina antes de responder; pode ignorar a temperatura." },
    { id: "gpt-4.1", name: "GPT-4.1", tier: "Avançado", price: [2, 8], hint: "Mais capaz, e mais caro." },
  ],
  gemini: [
    { id: "gemini-2.5-flash-lite", name: "Gemini 2.5 Flash-Lite", tier: "Econômico", price: [0.1, 0.4], hint: "O mais barato do Google. Bom para conversas simples." },
    { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", tier: "Equilibrado", price: [0.3, 2.5], hint: "Rápido e segue bem as instruções." },
    { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", tier: "Avançado", price: [1.25, 10], hint: "O mais capaz do Google, e o mais caro." },
  ],
};

// the providers in the list: Gemini only when its key is saved in Agentes de IA, Chaves (or the agent already uses it)
const PROVIDERS = [
  { id: "anthropic", name: "Anthropic (Claude)" },
  { id: "openai", name: "OpenAI (GPT)" },
  { id: "gemini", name: "Google (Gemini)" },
];
export const providerOptions = (keys, current) => PROVIDERS.filter((o) => o.id !== "gemini" || !!(keys && keys.gemini) || current === "gemini");
const TIER_COLOR = { "Econômico": "#15803d", Equilibrado: "#0369a1", "Avançado": "#b45309" };
const AVATAR_COLORS = ["#0b4279", "#0693e3", "#0f766e", "#16a34a", "#d97706", "#7c3aed", "#db2777", "#475569"];

const DEFAULT_SLOTS = [
  { key: "nome", label: "Nome", required: true },
  { key: "cidade", label: "Cidade", required: true },
  { key: "curso", label: "Curso de interesse", required: true },
  { key: "modalidade", label: "Modalidade (EAD, semipresencial)", required: false },
  { key: "forma_ingresso", label: "Forma de ingresso (vestibular, ENEM, transferência, segunda graduação)", required: false },
  { key: "semestre_transferencia", label: "Semestre em que está (se for transferência)", required: false },
];

// the headings the "Instruções" buttons add to the text, each with a short guide of what to write under it
const INSTRUCTION_BLOCKS = [
  ["Persona", "Quem é o agente: nome, de qual universidade ou polo fala e para quem."],
  ["Objetivo", "O que a conversa precisa alcançar. Ex.: entender o curso de interesse e passar para o consultor do polo."],
  ["Tom", "Como fala: próximo, respeitoso, frases curtas."],
  ["Restrições", "O que nunca fazer. Ex.: prometer bolsa, valor ou prazo que não está na base."],
  ["Exemplos", "Uma pergunta comum do aluno e a resposta esperada."],
];

const REGISTERS = [["", "Pelo tom de voz"], ["formal", "Formal"], ["informal", "Informal"], ["descontraido", "Descontraído"]];

// how the agent works: it answers the people, or it only follows the conversations and writes notes for the team
export const MODES = [
  ["responde", "Responde as pessoas", "Conversa com os leads nas conexões e filas escolhidas, usando as ferramentas ligadas abaixo."],
  ["acompanha", "Só acompanha", "Não envia nada ao lead. Lê a conversa (também a que alguém da equipe atende) e deixa uma nota interna com a resposta que daria, os dados que percebeu e quando uma pessoa deve assumir."],
];
// only the consultations start on: every action that changes something (CRM, task, tag, the end of the attendance) is turned on by the administrator
const ON_BY_DEFAULT = ["buscar_curso", "listar_polos"];

// the sections of the page, in the order of the menu: edit, settings, behaviors, internal tools, interactions, knowledge base, instructions, analyses
export const SECTIONS = [
  { key: "agente", label: "Editar agente", icon: User },
  { key: "configuracoes", label: "Configurações", icon: Settings },
  { key: "comportamentos", label: "Comportamentos", icon: Workflow },
  { key: "ferramentas", label: "Ferramentas internas", icon: Wrench },
  { key: "interacoes", label: "Interações", icon: CalendarClock },
  { key: "conhecimento", label: "Base de conhecimento", icon: BookOpen, saved: true },
  { key: "instrucoes", label: "Instruções", icon: FileText },
  { key: "analises", label: "Análises", icon: LineChart, saved: true },
];
// the old tabs (0 to 3) and the old sections still open where their content is now
const OLD_TAB = { 0: "agente", 1: "comportamentos", 2: "ferramentas", 3: "comportamentos" };
const MOVED = { descobrir: "comportamentos", modelo: "configuracoes", uso: "analises" };
export const sectionOf = (aba) => {
  if (OLD_TAB[aba]) return OLD_TAB[aba];
  if (MOVED[aba]) return MOVED[aba];
  return SECTIONS.some((s) => s.key === aba) ? aba : "agente";
};

// the fields "Corrigir dados do lead" may overwrite (the server keeps the same list, AgentOptions.LEAD_FIELDS)
export const LEAD_FIELD_CHOICES = [["nome", "Nome"], ["email", "E-mail"], ["cidade", "Cidade"], ["estado", "Estado"], ["curso", "Curso de interesse"], ["modalidade", "Modalidade"], ["forma_ingresso", "Forma de ingresso"], ["turno", "Turno"]];
// who takes the conversation when the agent hands it over
export const HANDOFF_TARGETS = [["polo", "Equipe do polo"], ["fila", "Uma fila"], ["atendentes", "Atendentes escolhidos"]];
// the columns the agent may never use (the server checks it again)
export const stageAllowed = (st) => !!st && (st.type || "open") === "open" && !/matr[ií]cul/i.test(String(st.name || ""));
export const GREETING_MAX = 300;

const useStyles = makeStyles((theme) => ({
  page: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" },
  body: {
    flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "260px minmax(0, 1fr)", gap: theme.spacing(3),
    [theme.breakpoints.down("sm")]: { display: "block", overflowY: "auto", overflowX: "hidden" },
  },
  // the left column: back, avatar, the menu and the buttons at the bottom
  side: { display: "flex", flexDirection: "column", minHeight: 0, borderRight: `1px solid ${theme.palette.divider}`, paddingRight: theme.spacing(2), [theme.breakpoints.down("sm")]: { borderRight: 0, paddingRight: 0, marginBottom: theme.spacing(2) } },
  back: { display: "inline-flex", alignItems: "center", gap: 6, border: 0, background: "none", cursor: "pointer", color: theme.palette.primary.main, fontFamily: "inherit", fontSize: 14, fontWeight: 600, padding: "6px 2px", alignSelf: "flex-start", "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 } },
  who: { display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 6, padding: theme.spacing(2, 0, 2.5), [theme.breakpoints.down("sm")]: { flexDirection: "row", textAlign: "left", padding: theme.spacing(0.5, 0, 1), gap: 12 } },
  avatar: { width: 104, height: 104, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontWeight: 800, fontSize: 34, letterSpacing: "0.02em", boxShadow: "0 10px 28px rgba(11,66,121,.22)", [theme.breakpoints.down("sm")]: { width: 48, height: 48, fontSize: 17, boxShadow: "none", flex: "none" } },
  name: { fontSize: 17, fontWeight: 700, lineHeight: 1.25, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  sub: { fontSize: 12.5, color: theme.palette.text.secondary },
  status: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, borderRadius: 999, padding: "2px 10px", marginTop: 2 },
  nav: {
    display: "flex", flexDirection: "column", gap: 2, overflowY: "auto", flex: 1, minHeight: 0, ...theme.scrollbarStyles,
    // phone and tablet: every section stays in view as a grid of chips, nothing hidden past the edge
    [theme.breakpoints.down("sm")]: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6, overflow: "visible", flex: "none" },
    [theme.breakpoints.down("xs")]: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
  },
  navItem: {
    display: "flex", alignItems: "center", gap: 12, border: 0, borderRadius: 10, padding: "10px 14px", background: "transparent", color: theme.palette.text.secondary,
    fontFamily: "inherit", fontSize: 14.5, fontWeight: 600, cursor: "pointer", textAlign: "left", whiteSpace: "nowrap", flex: "none",
    "&:hover": { background: theme.palette.action.hover, color: theme.palette.text.primary },
    "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 1 },
    "&[disabled]": { opacity: 0.45, cursor: "default" },
    [theme.breakpoints.down("sm")]: { gap: 8, padding: "8px 10px", fontSize: 13.5, minWidth: 0, border: `1px solid ${theme.palette.divider}`, "& > span": { overflow: "hidden", textOverflow: "ellipsis" } },
  },
  navOn: { background: "rgba(6,147,227,.10)", color: theme.palette.primary.main, "&:hover": { background: "rgba(6,147,227,.14)", color: theme.palette.primary.main } },
  foot: { display: "flex", flexDirection: "column", gap: 8, paddingTop: theme.spacing(2), marginTop: theme.spacing(1), borderTop: `1px solid ${theme.palette.divider}`, [theme.breakpoints.down("sm")]: { flexDirection: "row", borderTop: 0, paddingTop: 0, marginTop: theme.spacing(1), "& > *": { flex: 1 } } },
  footRow: { display: "flex", gap: 8, "& > *": { flex: 1 }, [theme.breakpoints.down("sm")]: { flex: 2 } },
  btn: { borderRadius: 10, height: 42, whiteSpace: "nowrap", textTransform: "none", fontWeight: 600, [theme.breakpoints.down("xs")]: { fontSize: 13, padding: "0 8px", minWidth: 0 } },
  // the section on the right
  panel: { overflowY: "auto", overflowX: "hidden", minHeight: 0, ...theme.scrollbarStyles, padding: theme.spacing(0.5, 0.5, 5), [theme.breakpoints.down("sm")]: { overflow: "visible" } },
  inner: { maxWidth: 760 },
  h: { fontSize: 17, fontWeight: 700, margin: 0, paddingBottom: theme.spacing(1.5), borderBottom: `1px solid ${theme.palette.divider}` },
  lead: { fontSize: 13.5, color: theme.palette.text.secondary, margin: theme.spacing(1.5, 0, 2) },
  group: { fontSize: 12.5, fontWeight: 700, color: theme.palette.text.secondary, margin: theme.spacing(3, 0, 1), textTransform: "uppercase", letterSpacing: "0.05em" },
  card: { border: `1px solid ${theme.palette.divider}`, borderRadius: 14, background: theme.palette.cards ? theme.palette.cards.background : theme.palette.background.paper, padding: theme.spacing(2, 2.5), marginBottom: theme.spacing(1.5), [theme.breakpoints.down("xs")]: { padding: theme.spacing(1.5) } },
  cardHead: { display: "flex", alignItems: "flex-start", gap: theme.spacing(1.5) },
  cardIcon: { width: 36, height: 36, borderRadius: 10, display: "grid", placeItems: "center", flex: "none", background: "rgba(6,147,227,.10)", color: theme.palette.primary.main },
  cardTitle: { fontWeight: 700, fontSize: 15 },
  cardText: { fontSize: 13, color: theme.palette.text.secondary, marginTop: 2, lineHeight: 1.45 },
  cardBody: { marginTop: theme.spacing(1.5), paddingTop: theme.spacing(1.5), borderTop: `1px solid ${theme.palette.divider}` },
  pill: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, borderRadius: 999, padding: "3px 10px", whiteSpace: "nowrap", flex: "none" },
  grid: { display: "grid", gap: theme.spacing(1.5), gridTemplateColumns: "repeat(2, minmax(0, 1fr))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary, margin: "4px 0 0" },
  colors: { display: "flex", gap: 10, flexWrap: "wrap" },
  color: { width: 32, height: 32, borderRadius: "50%", border: "2px solid transparent", cursor: "pointer", padding: 0, "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 } },
  colorOn: { borderColor: theme.palette.text.primary, boxShadow: "inset 0 0 0 2px #fff" },
  seg: { display: "flex", flexWrap: "wrap", gap: 8 },
  segBtn: { border: `1.5px solid ${theme.palette.divider}`, borderRadius: 10, padding: "8px 14px", background: "transparent", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, color: theme.palette.text.secondary, cursor: "pointer", "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 } },
  segOn: { borderColor: theme.palette.primary.main, color: theme.palette.primary.main, background: "rgba(6,147,227,.08)" },
  models: { display: "grid", gap: theme.spacing(1), gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" },
  model: { textAlign: "left", border: `1.5px solid ${theme.palette.divider}`, borderRadius: 12, padding: theme.spacing(1.25, 1.5), background: "transparent", cursor: "pointer", fontFamily: "inherit", color: "inherit", "&:hover": { borderColor: theme.palette.primary.light }, "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 } },
  modelOn: { borderColor: theme.palette.primary.main, background: "rgba(6,147,227,.06)" },
  tier: { display: "inline-block", fontSize: 11.5, fontWeight: 700, borderRadius: 999, padding: "2px 8px", marginLeft: 6, verticalAlign: 1 },
  // the cadence of retakes: numbered steps on a line
  cadHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, margin: theme.spacing(0.5, 0, 1.5) },
  cadTitle: { fontSize: 12.5, fontWeight: 700, color: theme.palette.text.secondary, textTransform: "uppercase", letterSpacing: "0.05em" },
  step: { display: "grid", gridTemplateColumns: "32px minmax(0, 1fr)", gap: theme.spacing(1.5), position: "relative", paddingBottom: theme.spacing(1.5) },
  stepLine: { position: "absolute", left: 15, top: 34, bottom: 0, width: 2, background: "rgba(6,147,227,.25)" },
  stepNum: { width: 32, height: 32, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontWeight: 700, fontSize: 13.5, background: theme.palette.primary.main, zIndex: 1 },
  stepCard: { border: `1px solid ${theme.palette.divider}`, borderRadius: 12, padding: theme.spacing(1, 1.5, 1.5) },
  stepTop: { display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14 },
  wait: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 14, color: theme.palette.text.secondary, margin: theme.spacing(1, 0, 0.5) },
  addStep: { width: "100%", border: `1.5px dashed ${theme.palette.divider}`, borderRadius: 12, padding: "10px 14px", background: "transparent", color: theme.palette.text.secondary, fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, "&:hover": { borderColor: theme.palette.primary.main, color: theme.palette.primary.main }, "&[disabled]": { opacity: 0.5, cursor: "default" } },
  lastRow: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: theme.spacing(1.5), padding: theme.spacing(1, 1.5), borderRadius: 12, background: "rgba(6,147,227,.06)", border: "1px solid rgba(6,147,227,.22)", color: theme.palette.primary.main, fontWeight: 700, fontSize: 14 },
  slot: { display: "flex", alignItems: "center", gap: theme.spacing(0.5), padding: theme.spacing(0.25, 1), borderRadius: 12, border: `1px solid ${theme.palette.divider}`, marginBottom: theme.spacing(0.75) },
  chips: { display: "flex", gap: 8, flexWrap: "wrap", margin: theme.spacing(0.5, 0, 1) },
  chip: { display: "inline-flex", alignItems: "center", gap: 6, border: `1px solid ${theme.palette.divider}`, borderRadius: 999, padding: "6px 12px", background: "transparent", fontFamily: "inherit", fontSize: 13, fontWeight: 600, color: theme.palette.text.primary, cursor: "pointer", "&:hover": { borderColor: theme.palette.primary.main, color: theme.palette.primary.main } },
  counter: { fontSize: 12.5, textAlign: "right", marginTop: 2 },
  testHead: { display: "flex", alignItems: "center", gap: 8, padding: theme.spacing(1.5, 2), borderBottom: `1px solid ${theme.palette.divider}` },
  testBody: { flex: 1, minHeight: 0, overflowY: "auto", padding: theme.spacing(1.5, 2) },
}));

// one option: title and explanation on the left, its switch on the right; what it needs shows below when it is on
const Opt = ({ classes, icon: Icon, title, text, checked, onChange, always, children, open }) => (
  <div className={classes.card}>
    <div className={classes.cardHead}>
      {Icon && <span className={classes.cardIcon}><Icon size={19} strokeWidth={LINE} /></span>}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className={classes.cardTitle}>{title}</div>
        {text && <div className={classes.cardText}>{text}</div>}
      </div>
      {always ? <span className={classes.pill} style={{ color: "#475569", background: "rgba(71,85,105,.12)" }}>{always}</span>
        : onChange ? <label style={{ display: "inline-flex", margin: 0, flex: "none" }}><Switch color="primary" checked={!!checked} onChange={(e) => onChange(e.target.checked)} inputProps={{ "aria-label": title }} /></label> : null}
    </div>
    {children && (open !== undefined ? open : checked !== false) && <div className={classes.cardBody}>{children}</div>}
  </div>
);

const blank = () => ({
  name: "", provider: "anthropic", model: MODEL_CHOICES.anthropic[0].id, apiKey: "", systemPrompt: "Você é a assistente virtual de matrículas da instituição. Seja acolhedora, objetiva e responda em português.",
  persona: { tone: "Acolhedor, direto e respeitoso. Trate o aluno pelo primeiro nome.", rules: "Faça uma pergunta por vez.\nSempre convide o aluno a falar com um consultor para a proposta.", forbidden: "Prometer mensalidade fixa até o fim do curso.\nPrometer desconto ou bolsa sem a proposta oficial.\nPedir CPF ou dados de pagamento." },
  handoffMessage: "Vou chamar um consultor da nossa equipe para continuar com você. Um momento, por favor.",
  maxTokens: 350, maxHistory: 12, dailyTokenCap: 300000, handoffAfterTurns: 14, waitSeconds: 4, slots: null, functions: [], active: true, institutionId: "", queueId: "", whatsappId: "", whatsappIds: [],
});

const initialsOf = (name) => String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "IA";

// the retakes as the screen edits them: the saved cadence, or the single retake saved before the cadence existed
export const stepsOf = (followUp) => {
  const f = followUp || {};
  const raw = Array.isArray(f.steps) && f.steps.length ? f.steps : [{ minutes: f.minutes ?? 30, message: f.message ?? "Posso continuar te ajudando com sua matrícula?" }];
  return raw.slice(0, MAX_FOLLOW_UPS).map((s) => ({ minutes: Number(s.minutes) || 30, message: String(s.message || "") }));
};

// "Passar para a equipe depois de N ofensas" (Comportamentos): 2 by default, 0 turns it off (the same rule of the server, AgentOptions)
export const offenseLimitOf = (p) => {
  const raw = p && p.offenseLimit;
  const n = Number(raw);
  if (raw === undefined || raw === null || raw === "" || !Number.isFinite(n)) return 2;
  return Math.min(10, Math.max(0, Math.floor(n)));
};
// "Encerrar quando a pessoa some" (Configurações): off by default, asks after 10 minutes and ends 30 minutes later
export const idleCloseOf = (p) => {
  const i = (p && p.idleClose) || {};
  return { enabled: i.enabled === true, askMinutes: Number(i.askMinutes) || 10, closeMinutes: Number(i.closeMinutes) || 30 };
};
// it and the retakes ("Retomada automática") never stay on together: turning one on turns the other off (the cadence is kept)
export const withIdleClose = (persona, patch) => {
  const next = { ...persona, idleClose: { ...idleCloseOf(persona), ...patch } };
  return patch.enabled === true ? { ...next, followUp: { ...(persona.followUp || {}), enabled: false } } : next;
};
export const withFollowUp = (persona, patch) => {
  const next = { ...persona, followUp: { ...(persona.followUp || {}), ...patch } };
  return patch.enabled === true ? { ...next, idleClose: { ...idleCloseOf(persona), enabled: false } } : next;
};

// THE EDITOR OF ONE AGENT, as a page: a menu of sections on the left (on the phone, a row on top) and the section on the right. Everything is saved
// together with "Publicar" (or kept apart with "Salvar rascunho"); "Base de conhecimento" and "Análises" read the saved agent, so they open after it exists.
const AgentStudio = () => {
  const classes = useStyles();
  const history = useHistory();
  const location = useLocation();
  const { id: rawId } = useParams();
  const isNew = rawId === "novo";
  const { user } = useContext(AuthContext) || {};
  const canSetKey = isStrictAdmin(user);

  const uiV2Agentes = useUiV2("agentes");
  const section = useMemo(() => sectionOf(new URLSearchParams(location.search).get("aba")), [location.search]);
  const go = (key) => history.replace(`${location.pathname}?aba=${key}`);

  const [agent, setAgent] = useState(null); // the saved agent (null while new or loading)
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [v, setV] = useState(blank());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [draftState, setDraftState] = useState("none");
  const [queues, setQueues] = useState([]);
  const [connections, setConnections] = useState([]);
  const [institutions, setInstitutions] = useState([]);
  const [tags, setTags] = useState([]);
  const [providerKeys, setProviderKeys] = useState(null);
  const [users, setUsers] = useState([]);
  const [stages, setStages] = useState([]);
  const [hours, setHours] = useState({ loading: true, text: "", failed: false });
  const [testing, setTesting] = useState(false);

  const load = useCallback(() => {
    if (isNew) return;
    setLoading(true);
    setFailed(false);
    api.get("/ai-agents").then(({ data }) => {
      const found = (Array.isArray(data) ? data : []).find((a) => String(a.id) === String(rawId));
      if (!found) { toast.warn("Agente não encontrado."); history.replace("/ai-agents"); return; }
      setAgent(found);
      setV({ ...blank(), ...found, persona: { ...blank().persona, ...(found.persona || {}) }, queueId: found.queueId || "", whatsappId: "", whatsappIds: [...new Set([found.whatsappId, ...(Array.isArray(found.whatsappIds) ? found.whatsappIds : [])].filter(Boolean).map(Number))] });
      setDraftState(found.persona && found.persona.draft ? "available" : "none");
      setDirty(false);
    }).catch((e) => { toastError(e); setFailed(true); }).finally(() => setLoading(false));
  }, [isNew, rawId, history]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    api.get("/queue").then(({ data }) => setQueues(Array.isArray(data) ? data : [])).catch(() => undefined);
    api.get("/ai-agents/providers").then(({ data }) => setProviderKeys(data || null)).catch(() => undefined);
    api.get("/whatsapp").then(({ data }) => setConnections(Array.isArray(data) ? data : [])).catch(() => undefined);
    api.get("/tags").then(({ data }) => setTags(Array.isArray(data) ? data : (data && data.tags) || [])).catch(() => undefined);
    fetchAllUsers().then((list) => setUsers(Array.isArray(list) ? list : [])).catch(() => undefined);
    api.get("/lead-stages").then(({ data }) => setStages(Array.isArray(data) ? data : [])).catch(() => undefined);
    api.get("/ai-agents/booking-hours").then(({ data }) => setHours({ loading: false, text: (data && data.hours) || "", custom: !!(data && data.custom), failed: false })).catch(() => setHours({ loading: false, text: "", failed: true }));
    api.get("/institutions").then(({ data }) => {
      const active = (Array.isArray(data) ? data : []).filter((item) => item.active !== false);
      setInstitutions(active);
      if (isNew) {
        const current = active.find((item) => item.isDefault) || active[0];
        if (current) setV((cur) => ({ ...cur, institutionId: cur.institutionId || current.id }));
      }
    }).catch(() => undefined);
  }, [isNew]);

  const set = (k, val) => { setDirty(true); setV((cur) => ({ ...cur, [k]: val })); };
  const setPersona = (k, val) => { setDirty(true); setV((cur) => ({ ...cur, persona: { ...cur.persona, [k]: val } })); };
  const p = v.persona || {};
  const intro = useIntro(String(p.assistantName || "").trim(), (p.commercial && p.commercial.greeting) || "");
  const slots = Array.isArray(v.slots) && v.slots.length ? v.slots : DEFAULT_SLOTS;
  const steps = stepsOf(p.followUp);
  const setFollow = (patch) => { setDirty(true); setV((cur) => ({ ...cur, persona: withFollowUp(cur.persona || {}, { steps: stepsOf((cur.persona || {}).followUp), ...patch }) })); };
  const setIdle = (patch) => { setDirty(true); setV((cur) => ({ ...cur, persona: withIdleClose(cur.persona || {}, patch) })); };
  const idle = idleCloseOf(p);
  // what is typed (empty while the field is being edited; the server keeps the default for an empty value)
  const rawIdle = (key, fallback) => (p.idleClose && p.idleClose[key] !== undefined && p.idleClose[key] !== null ? p.idleClose[key] : fallback);
  const setStep = (i, patch) => setFollow({ steps: steps.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const tools = p.tools || {};
  const toolOn = (name) => (tools[name] === undefined ? ON_BY_DEFAULT.includes(name) : tools[name] === true);
  const watching = p.mode === "acompanha";
  const setTool = (name, on) => setPersona("tools", { ...tools, [name]: on });
  const toolTagIds = (Array.isArray(p.toolTags) ? p.toolTags : []).map((t) => Number(t.id));
  const toolStageIds = (Array.isArray(p.toolStages) ? p.toolStages : []).map((t) => Number(t.id));
  const leadFields = Array.isArray(p.leadFields) ? p.leadFields : [];
  const greeting = p.greeting || {};
  const target = p.handoffTarget || {};
  const targetKind = ["fila", "atendentes"].includes(target.kind) ? target.kind : "polo";
  const openStages = stages.filter(stageAllowed);
  const draft = (agent && agent.persona && agent.persona.draft) || null;
  const color = p.avatarColor || AVATAR_COLORS[0];
  const promptLength = String(v.systemPrompt || "").length;

  const payloadOf = () => {
    const persona = { ...(v.persona || {}) };
    delete persona.draft;
    // the tags carry their name: the server keeps only those that exist, with the current name
    const saved = Array.isArray(p.toolTags) ? p.toolTags : [];
    persona.toolTags = toolTagIds.map((tid) => { const t = tags.find((x) => Number(x.id) === tid) || saved.find((x) => Number(x.id) === tid); return { id: tid, name: t ? t.name : "" }; }).filter((t) => t.name);
    // the columns too (the server keeps only open ones that exist, never the won one)
    const savedStages = Array.isArray(p.toolStages) ? p.toolStages : [];
    persona.toolStages = toolStageIds.map((sid) => { const st = stages.find((x) => Number(x.id) === sid) || savedStages.find((x) => Number(x.id) === sid); return { id: sid, name: st ? st.name : "" }; }).filter((st) => st.name);
    return { ...v, persona, name: v.name.trim(), queueId: v.queueId || null, whatsappId: null, whatsappIds: Array.isArray(v.whatsappIds) ? v.whatsappIds : [], slots: v.slots };
  };
  const check = () => {
    if (!v.name.trim()) { toast.warn("Dê um nome ao agente."); go("agente"); return false; }
    if (!String(v.model || "").trim()) { toast.warn("Escolha o modelo do agente."); go("configuracoes"); return false; }
    if (greeting.enabled && !String(greeting.text || "").trim()) { toast.warn("Escreva a saudação automática ou desligue a opção."); go("configuracoes"); return false; }
    if (promptLength > INSTRUCTIONS_MAX) { toast.warn("As instruções passam de 15.000 caracteres."); go("instrucoes"); return false; }
    return true;
  };
  const save = async () => {
    if (!check()) return;
    setSaving(true);
    try {
      const { data } = isNew ? await api.post("/ai-agents", payloadOf()) : await api.put(`/ai-agents/${agent.id}`, payloadOf());
      setDirty(false);
      if (isNew) { toast.success("Agente criado. Agora ensine o que ele precisa saber."); history.push(`/ai-agents/${data.id}/central?secao=ensinar`); return; }
      toast.success("Publicado: o agente já atende assim.");
      load();
    } catch (err) { toastError(err); }
    setSaving(false);
  };
  const saveDraft = async () => {
    if (!check()) return;
    setSaving(true);
    try {
      await api.put(`/ai-agents/${agent.id}/draft`, payloadOf());
      toast.success("Rascunho salvo. Quem atende continua com a versão publicada; teste com “usar o rascunho” e publique quando estiver pronto.");
      load();
    } catch (err) { toastError(err); }
    setSaving(false);
  };
  const openDraft = () => { setV((cur) => ({ ...cur, ...draft, persona: { ...blank().persona, ...(draft.persona || cur.persona || {}) } })); setDraftState("open"); setDirty(true); };
  const discardDraft = async () => {
    try { await api.delete(`/ai-agents/${agent.id}/draft`); toast.success("Rascunho descartado."); load(); } catch (err) { toastError(err); }
  };
  const back = async () => {
    if (dirty && !(await confirmDialog({ title: "Sair sem salvar?", message: "Há alterações que não foram publicadas nem salvas como rascunho.", confirmText: "Sair sem salvar", tone: "danger" }))) return;
    history.push(isNew ? "/ai-agents" : `/ai-agents/${agent.id}/central`);
  };
  const addBlock = (title, guide) => {
    const cur = String(v.systemPrompt || "").trimEnd();
    set("systemPrompt", `${cur}${cur ? "\n\n" : ""}## ${title}\n${guide}`);
  };
  // "Testar": the chat of the tester with what is on the screen now (nothing is saved; the server applies it only in memory)
  const draftOnScreen = () => { const d = payloadOf(); delete d.apiKey; return d; };
  const ping = async () => {
    setPinging(true);
    try { const { data } = await api.post(`/ai-agents/${agent.id}/ping`); toast.success(`Conexão ok: ${data.model} respondeu em ${(data.ms / 1000).toFixed(1)} s.`); } catch (err) { toastError(err); }
    setPinging(false);
  };

  // on the phone the menu is a row: the open section is brought into view
  useEffect(() => {
    const el = document.querySelector(`[data-section="${section}"]`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [section, loading]);

  if (failed) return <MainContainer><div className={classes.page}><ErrorState title="Não foi possível carregar o agente." onRetry={load} /></div></MainContainer>;
  if (loading) return <MainContainer><div className={classes.page} style={{ flexDirection: "row", gap: 24 }}><div className="ui-skeleton" style={{ width: 240, borderRadius: 16 }} /><div className="ui-skeleton" style={{ flex: 1, minHeight: 320, borderRadius: 16 }} /></div></MainContainer>;

  const choices = MODEL_CHOICES[v.provider] || [];
  const custom = !choices.some((m) => m.id === v.model);
  const follow = p.followUp || {};
  const followOn = follow.enabled === true;
  const tempOn = p.temperature !== undefined && p.temperature !== null;
  const topicText = (val) => (Array.isArray(val) ? val.join("\n") : val || "");
  const opt = (props) => <Opt classes={classes} {...props} />;
  // what the agent can do, in one line (the switches below are the permissions)
  const allowed = [
    "Salvar os dados do lead", "Passar para a equipe",
    toolOn("buscar_curso") && "Buscar cursos", toolOn("listar_polos") && "Listar polos", p.simulateScholarship === true && "Estimar bolsa",
    toolOn("colocar_etiqueta") && "Colocar etiqueta", toolOn("tirar_etiqueta") && "Tirar etiqueta", toolOn("criar_lead") && "Criar lead", toolOn("atualizar_lead") && "Corrigir dados do lead",
    toolOn("mover_etapa") && "Mover de etapa", toolOn("criar_tarefa") && "Criar tarefa", toolOn("adicionar_nota") && "Adicionar nota",
    toolOn("agendar_horario") && "Marcar ligação, visita ou demonstração", toolOn("encerrar_atendimento") && "Encerrar o atendimento",
    (Array.isArray(v.functions) ? v.functions : []).length > 0 && `Iniciar ${v.functions.length} ${v.functions.length === 1 ? "fluxo" : "fluxos"}`,
  ].filter(Boolean);

  return (
    <MainContainer>
      <div className={classes.page}>
        <div className={classes.body}>
          <aside className={classes.side}>
            <button type="button" className={classes.back} onClick={back}><ArrowLeft size={16} strokeWidth={LINE} />{isNew ? "Voltar para agentes de IA" : "Voltar para a central do agente"}</button>
            <div className={classes.who}>
              <span className={classes.avatar} style={{ background: color }} aria-hidden="true">{initialsOf(p.assistantName || v.name)}</span>
              <div style={{ minWidth: 0, maxWidth: "100%" }}>
                <div className={classes.name} title={v.name}>{v.name.trim() || "Novo agente de IA"}</div>
                <div className={classes.sub}>{v.provider === "openai" ? "OpenAI" : v.provider === "gemini" ? "Gemini" : "Claude"} · {v.model || "sem modelo"}</div>
                <span className={classes.status} style={v.active ? { color: "#15803d", background: "rgba(22,163,74,.12)" } : { color: "#64748b", background: "rgba(100,116,139,.14)" }}>{v.active ? (watching ? "Só acompanha" : "Ligado") : "Desligado"}{dirty ? " · não salvo" : ""}</span>
              </div>
            </div>
            <nav className={classes.nav} aria-label="Seções do agente">
              {SECTIONS.map((s) => {
                const Icon = s.icon;
                const off = s.saved && isNew;
                return (
                  <button key={s.key} type="button" data-section={s.key} disabled={off} title={off ? "Disponível depois de criar o agente" : undefined}
                    className={`${classes.navItem} ${section === s.key ? classes.navOn : ""}`} aria-current={section === s.key ? "page" : undefined} onClick={() => go(s.key)}>
                    <Icon size={20} strokeWidth={LINE} style={{ flex: "none" }} /><span>{s.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className={classes.foot}>
              {!isNew && (
                <div className={classes.footRow}>
                  <Button variant="outlined" className={classes.btn} onClick={() => setShowHistory(true)} startIcon={<History size={16} strokeWidth={LINE} />}>Histórico</Button>
                  <Button variant="outlined" color="primary" className={classes.btn} onClick={saveDraft} disabled={saving}>Rascunho</Button>
                </div>
              )}
              {!isNew && <Button variant="outlined" color="primary" className={classes.btn} onClick={() => setTesting(true)} startIcon={<Play size={16} strokeWidth={LINE} />}>Testar</Button>}
              <Button variant="contained" color="primary" disableElevation className={classes.btn} onClick={save} disabled={saving}>{saving ? <CircularProgress size={18} color="inherit" /> : isNew ? "Criar agente" : "Publicar"}</Button>
            </div>
          </aside>

          <div className={classes.panel}>
            <div className={classes.inner}>
              {!isNew && draft && draftState !== "none" && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 14px", marginBottom: 16, borderRadius: 12, background: "rgba(245,158,11,.12)", border: "1px solid rgba(245,158,11,.35)", fontSize: 13 }}>
                  <span style={{ flex: "1 1 240px" }}>
                    {draftState === "open"
                      ? "Você está vendo o rascunho. “Publicar” coloca estas mudanças no atendimento; “Rascunho” guarda sem publicar."
                      : `Há mudanças não publicadas (rascunho salvo em ${new Date(draft.savedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}).`}
                  </span>
                  {draftState === "available" && <Button size="small" variant="outlined" onClick={openDraft}>Abrir rascunho</Button>}
                  <Button size="small" onClick={discardDraft}>Descartar rascunho</Button>
                </div>
              )}

              {section === "agente" && (
                <>
                  <h2 className={classes.h}>Editar agente</h2>
                  <p className={classes.lead}>Como o agente aparece para a equipe e para quem conversa com ele.</p>
                  <div className={classes.card}>
                    <div className={classes.grid}>
                      <TextField variant="outlined" margin="dense" label="Nome interno (só a equipe vê)" required value={v.name} onChange={(e) => set("name", e.target.value)} inputProps={{ maxLength: 80 }} />
                      <TextField variant="outlined" margin="dense" label="Nome com que se apresenta" placeholder="Estela" value={p.assistantName || ""} onChange={(e) => setPersona("assistantName", e.target.value)} inputProps={{ maxLength: 40 }} />
                    </div>
                    <TextField select fullWidth variant="outlined" margin="dense" label="Universidade" required value={v.institutionId || ""} onChange={(e) => set("institutionId", e.target.value)} helperText="O agente e a base de conhecimento atendem só esta universidade.">
                      {institutions.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}{item.isDefault ? " (padrão)" : ""}</MenuItem>)}
                    </TextField>
                    <TextField fullWidth multiline rows={2} variant="outlined" margin="dense" label="Descrição (só a equipe vê)" value={p.description || ""} onChange={(e) => setPersona("description", e.target.value)} inputProps={{ maxLength: 300 }} placeholder="Ex.: atende os leads de graduação EAD do Instagram e do site." />
                    {intro && p.commercial && <p className={classes.hint}>Primeira mensagem de cada conversa: “{intro}”</p>}
                  </div>
                  {uiV2Agentes && v.active && !watching && !v.queueId && !(v.whatsappIds || []).length && <p className={classes.hint} role="note">{i18n.t("agentes.onAllHint")}</p>}
                  {opt({ title: "Agente ligado", text: !v.active ? "Desligado: as conversas ficam com a equipe." : watching ? "Acompanha as conversas das conexões e filas escolhidas em Configurações, sem responder." : "Responde as pessoas nas conexões e filas escolhidas em Configurações.", checked: !!v.active, onChange: (on) => set("active", on) })}
                  {opt({
                    icon: watching ? Eye : MessageSquare, title: "Como o agente trabalha", text: (MODES.find(([key]) => key === (watching ? "acompanha" : "responde")) || [])[2], open: true,
                    children: (
                      <>
                        <div className={classes.seg} role="radiogroup" aria-label="Como o agente trabalha">
                          {MODES.map(([key, label]) => (
                            <button key={key} type="button" role="radio" aria-checked={(watching ? "acompanha" : "responde") === key} className={`${classes.segBtn} ${(watching ? "acompanha" : "responde") === key ? classes.segOn : ""}`} onClick={() => setPersona("mode", key)}>{label}</button>
                          ))}
                        </div>
                        {watching && <p className={classes.hint}>As notas aparecem na conversa, em Notas internas, uma por mensagem nova do lead. Retomadas, fluxos e agendamentos ficam desligados. O consumo conta como sugestão do copiloto, dentro do limite diário do agente.</p>}
                        {watching && (
                          <FormControlLabel style={{ marginTop: 8 }} control={<Switch color="primary" checked={p.observeWrites === true} onChange={(e) => setPersona("observeWrites", e.target.checked)} />}
                            label="Gravar no CRM o que perceber" />
                        )}
                        {watching && <p className={classes.hint}>Ligado, preenche só os campos vazios do lead (nome, e-mail, cidade, curso...) e coloca as etiquetas da lista de Ferramentas internas. Nunca responde, não muda etapa nem passa a conversa.</p>}
                      </>
                    ),
                  })}
                  {opt({
                    title: "Cor do avatar", text: "Ajuda a equipe a reconhecer o agente nas listas.", open: true,
                    children: (
                      <div className={classes.colors} role="radiogroup" aria-label="Cor do avatar">
                        {AVATAR_COLORS.map((c) => (
                          <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={`Cor ${c}`} className={`${classes.color} ${color === c ? classes.colorOn : ""}`} style={{ background: c }} onClick={() => setPersona("avatarColor", c)} />
                        ))}
                      </div>
                    ),
                  })}
                </>
              )}

              {section === "configuracoes" && (
                <>
                  <h2 className={classes.h}>Configurações</h2>
                  <p className={classes.lead}>Onde o agente atende, quanto ele lê da conversa, como cumprimenta, de quais assuntos pode falar e qual modelo usa.</p>
                  {opt({
                    icon: Workflow, title: "Onde atende", text: "Sem nenhuma conexão marcada, atende as conexões que não têm outro agente.", open: true,
                    children: (
                      <div className={classes.grid}>
                        <TextField select variant="outlined" margin="dense" label="Fila" value={v.queueId} onChange={(e) => set("queueId", e.target.value)} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}>
                          <MenuItem value="">Todas as filas</MenuItem>
                          {queues.map((q) => (<MenuItem key={q.id} value={q.id}>{q.name}</MenuItem>))}
                        </TextField>
                        <TextField select variant="outlined" margin="dense" label="Conexões" value={v.whatsappIds || []} onChange={(e) => set("whatsappIds", e.target.value)} InputLabelProps={{ shrink: true }}
                          SelectProps={{ multiple: true, displayEmpty: true, renderValue: (sel) => (sel.length ? connections.filter((c) => sel.includes(c.id)).map((c) => c.name).join(", ") || `${sel.length} conexão(ões)` : "Todas as conexões") }}>
                          {connections.map((c) => (<MenuItem key={c.id} value={c.id}><Checkbox color="primary" size="small" checked={(v.whatsappIds || []).includes(c.id)} />{c.name}</MenuItem>))}
                        </TextField>
                      </div>
                    ),
                  })}
                  {opt({
                    icon: Clock, title: "Leitura da conversa", text: "Quanto o agente espera, quanto lê e quando devolve a conversa para a equipe.", open: true,
                    children: (
                      <div className={classes.grid}>
                        <TextField type="number" variant="outlined" margin="dense" label="Esperar antes de responder (segundos)" value={v.waitSeconds} onChange={(e) => set("waitSeconds", Number(e.target.value))} inputProps={{ min: 0, max: 15 }} helperText="De 0 a 15. Várias mensagens seguidas viram uma resposta só." />
                        <TextField type="number" variant="outlined" margin="dense" label="Mensagens consideradas" value={v.maxHistory || 12} onChange={(e) => set("maxHistory", Number(e.target.value))} inputProps={{ min: 6, max: 24 }} helperText="De 6 a 24. Um resumo guarda o que veio antes." />
                        <TextField type="number" variant="outlined" margin="dense" label="Limite de respostas por atendimento" value={v.handoffAfterTurns} onChange={(e) => set("handoffAfterTurns", Number(e.target.value))} inputProps={{ min: 1, max: 100 }} />
                        <TextField select variant="outlined" margin="dense" label="Ao atingir o limite de respostas" value={p.turnLimitAction === "encerrar" ? "encerrar" : "equipe"} onChange={(e) => setPersona("turnLimitAction", e.target.value)}
                          helperText={p.turnLimitAction === "encerrar" ? "Despede-se e encerra. Se a pessoa voltar, a contagem recomeça." : "A conversa vai para quem assume, com um resumo."}>
                          <MenuItem value="equipe">Passar para a equipe</MenuItem>
                          <MenuItem value="encerrar">Encerrar o atendimento</MenuItem>
                        </TextField>
                        <TextField type="number" variant="outlined" margin="dense" label="Limite diário de tokens (0 = sem limite)" value={v.dailyTokenCap} onChange={(e) => set("dailyTokenCap", Number(e.target.value))} helperText="Ao atingir, as conversas vão para a equipe." />
                      </div>
                    ),
                  })}
                  {opt({
                    icon: Hourglass, title: "Encerrar quando a pessoa some",
                    text: "Se a pessoa parar de responder depois da última mensagem do agente, ele pergunta uma vez “Posso ajudar em mais alguma coisa?” e, sem resposta, encerra o atendimento. Não funciona junto com a Retomada automática: ligar um desliga o outro.",
                    checked: idle.enabled, onChange: (on) => setIdle({ enabled: on }),
                    children: idle.enabled ? (
                      <>
                        <div className={classes.grid}>
                          <TextField type="number" variant="outlined" margin="dense" label="Perguntar depois de (minutos)" value={rawIdle("askMinutes", 10)} onChange={(e) => setIdle({ askMinutes: e.target.value === "" ? "" : Number(e.target.value) })} inputProps={{ min: 3, max: 1380 }} helperText="Mínimo de 3 minutos." />
                          <TextField type="number" variant="outlined" margin="dense" label="Encerrar depois de mais (minutos)" value={rawIdle("closeMinutes", 30)} onChange={(e) => setIdle({ closeMinutes: e.target.value === "" ? "" : Number(e.target.value) })} inputProps={{ min: 3, max: 1380 }} helperText="Contados a partir da pergunta." />
                        </div>
                        <p className={classes.hint}>Nunca encerra uma conversa que alguém da equipe assumiu. Se a conexão manda a pesquisa de satisfação ao encerrar, ela vai junto.</p>
                      </>
                    ) : null,
                  })}
                  {opt({ icon: ListChecks, title: "Apenas atendimento atual", text: "Lê só as mensagens deste atendimento. Ligado, o que a pessoa disse em atendimentos anteriores e o resumo deles ficam de fora.", checked: p.currentOnly === true, onChange: (on) => setPersona("currentOnly", on) })}
                  {opt({
                    icon: MessageSquare, title: "Saudação automática", text: "Uma mensagem fixa enviada uma vez, na primeira resposta de cada atendimento, antes da resposta da IA.",
                    checked: greeting.enabled === true, onChange: (on) => setPersona("greeting", { ...greeting, enabled: on }),
                    children: greeting.enabled === true ? (
                      <>
                        <TextField fullWidth multiline rows={2} variant="outlined" margin="dense" label="Texto da saudação" value={greeting.text || ""} onChange={(e) => setPersona("greeting", { ...greeting, text: e.target.value })}
                          inputProps={{ maxLength: GREETING_MAX }} placeholder="Olá! Aqui é a assistente de matrículas. Vou te ajudar a escolher o seu curso." error={!String(greeting.text || "").trim()} />
                        <div className={classes.counter}>{String(greeting.text || "").length} / {GREETING_MAX} caracteres</div>
                        <p className={classes.hint}>Sem emojis. Vale para o agente que responde. O agente comercial usa a apresentação dele.</p>
                      </>
                    ) : null,
                  })}
                  {opt({
                    icon: Info, title: "Falar só de assuntos da instituição", text: "Cursos, matrícula, polos e atendimento. Para outros assuntos, o agente diz que não pode ajudar e volta ao tema.",
                    checked: p.limitSubjects !== false, onChange: (on) => setPersona("limitSubjects", on), open: true,
                    children: (
                      <>
                        <div className={classes.grid}>
                          <TextField multiline rows={4} variant="outlined" margin="dense" label="Também pode falar de (um por linha)" value={topicText(p.allowedTopics)} onChange={(e) => setPersona("allowedTopics", e.target.value)} placeholder={"Vagas de estágio\nFIES e PROUNI"} />
                          <TextField multiline rows={4} variant="outlined" margin="dense" label="Nunca fala de (um por linha)" value={topicText(p.blockedTopics)} onChange={(e) => setPersona("blockedTopics", e.target.value)} placeholder={"Outras faculdades\nPolítica"} />
                        </div>
                        <p className={classes.hint}>Até 20 assuntos em cada lista.</p>
                      </>
                    ),
                  })}
                  {opt({
                    icon: BookOpen, title: "Aprender com a equipe", text: "Quando o agente não souber, a resposta da equipe vira conhecimento dele depois que você aprovar.",
                    checked: v.learnFromTeam !== false, onChange: (on) => set("learnFromTeam", on), open: true,
                    children: (
                      <>
                        <TextField fullWidth variant="outlined" margin="dense" label="O que dizer quando não souber" value={p.unknownMessage || ""} onChange={(e) => setPersona("unknownMessage", e.target.value)} placeholder="Ótima pergunta! Vou confirmar com a nossa equipe e já te respondo." />
                        <div className={classes.grid}>
                          <TextField variant="outlined" margin="dense" label="WhatsApp para receber os avisos" placeholder="(69) 99999-0000" value={v.reviewNumber || ""} onChange={(e) => set("reviewNumber", e.target.value)} helperText="Vazio: sem aviso." />
                          <TextField select variant="outlined" margin="dense" label="Enviar os avisos pela conexão" value={v.reviewWhatsappId || ""} onChange={(e) => set("reviewWhatsappId", e.target.value)} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}>
                            <MenuItem value="">Conexão padrão</MenuItem>
                            {connections.map((c) => (<MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>))}
                          </TextField>
                        </div>
                      </>
                    ),
                  })}
                  <div className={classes.group}>Modelo</div>
                  <p className={classes.hint} style={{ marginTop: -4 }}>Qual IA responde e com quanta liberdade. Modelos maiores entendem melhor e custam mais.</p>
{opt({
                    icon: Brain, title: "Modelo de IA", text: "Preços de referência do provedor, em US$ por milhão de tokens (entrada / saída). O valor real vem da conta de vocês.", open: true,
                    children: (
                      <>
                        <TextField select variant="outlined" margin="dense" label="Provedor" style={{ minWidth: 240 }} disabled={!canSetKey && !!(agent && agent.apiKey)} helperText={!canSetKey && agent && agent.apiKey ? "Este agente usa a chave própria do administrador: só ele troca o provedor." : undefined}
                          value={v.provider} onChange={(e) => { const prov = e.target.value; setDirty(true); setV((cur) => ({ ...cur, provider: prov, model: MODEL_CHOICES[prov][0].id })); }}>
                          {providerOptions(providerKeys, v.provider).map((o) => <MenuItem key={o.id} value={o.id}>{o.name}</MenuItem>)}
                        </TextField>
                        <div className={classes.models} role="radiogroup" aria-label="Modelo" style={{ marginTop: 8 }}>
                          {choices.map((m) => (
                            <button key={m.id} type="button" role="radio" aria-checked={v.model === m.id} className={`${classes.model} ${v.model === m.id ? classes.modelOn : ""}`} onClick={() => set("model", m.id)}>
                              <div style={{ fontWeight: 700 }}>{m.name}<span className={classes.tier} style={{ color: TIER_COLOR[m.tier], background: `${TIER_COLOR[m.tier]}1f` }}>{m.tier}</span></div>
                              <div className={classes.hint}>{m.hint}</div>
                              <div className={classes.hint}>US$ {String(m.price[0]).replace(".", ",")} / {String(m.price[1]).replace(".", ",")}</div>
                            </button>
                          ))}
                        </div>
                        <TextField fullWidth variant="outlined" margin="dense" label="Outro modelo (nome exato)" value={custom ? v.model : ""} onChange={(e) => set("model", e.target.value)} helperText="Só se o modelo não estiver na lista. O nome precisa existir na conta do provedor." />
                      </>
                    ),
                  })}
                  {opt({
                    title: "Escolher a temperatura", text: "Sem isso, vale o padrão do modelo. Perto de 0: respostas previsíveis. Perto de 1: mais variadas. Para atendimento, entre 0,2 e 0,5.",
                    checked: tempOn, onChange: (on) => setPersona("temperature", on ? 0.4 : null),
                    children: tempOn ? (
                      <div style={{ maxWidth: 440, padding: "0 8px" }}>
                        <Slider value={Number(p.temperature)} min={0} max={1} step={0.05} valueLabelDisplay="auto" aria-label="Temperatura" onChange={(e, val) => setPersona("temperature", val)} />
                        <p className={classes.hint}>Alguns modelos ignoram este ajuste.</p>
                      </div>
                    ) : null,
                  })}
                  {opt({ title: "Entender áudios", text: "Transcreve o áudio do lead antes de responder. Desligado, o agente pede para a pessoa escrever.", checked: p.understandAudio !== false, onChange: (on) => setPersona("understandAudio", on) })}
                  {opt({
                    icon: FileText, title: "Tamanho máximo da resposta", text: "De 100 a 1.200 tokens, incluindo ferramentas. Respostas curtas gastam menos.", open: true,
                    children: <TextField type="number" variant="outlined" margin="dense" label="Tokens" value={v.maxTokens} onChange={(e) => set("maxTokens", Number(e.target.value))} inputProps={{ min: 100, max: 1200 }} style={{ width: 180 }} />,
                  })}
                  {opt({
                    icon: Settings, title: "Chave de IA própria", text: canSetKey ? "Opcional. Vazio: usa a chave de IA geral." : "Só o administrador põe ou troca a chave própria do agente.", open: true,
                    children: (
                      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                        <TextField variant="outlined" size="small" type="password" autoComplete="new-password" label="Chave" disabled={!canSetKey} value={v.apiKey || ""} onChange={(e) => set("apiKey", e.target.value)} style={{ flex: "1 1 240px" }} InputProps={{ style: { height: 40 } }} />
                        {agent && agent.id && <Button variant="outlined" disabled={pinging} onClick={ping} style={{ borderRadius: 10, height: 40, textTransform: "none" }}>{pinging ? "Testando..." : "Testar conexão"}</Button>}
                      </div>
                    ),
                  })}
                </>
              )}

              {section === "comportamentos" && (
                <>
                  <h2 className={classes.h}>Comportamentos</h2>
                  <p className={classes.lead}>O jeito de falar, para quem passar a conversa, como retomar quem parou de responder e o que descobrir.</p>
                  {opt({
                    title: "Estilo de comunicação", text: "O agente nunca usa emojis com os leads.", open: true,
                    children: (
                      <>
                        <div className={classes.seg} role="radiogroup" aria-label="Estilo de comunicação">
                          {REGISTERS.map(([key, label]) => (
                            <button key={key || "tom"} type="button" role="radio" aria-checked={(p.register || "") === key} className={`${classes.segBtn} ${(p.register || "") === key ? classes.segOn : ""}`} onClick={() => setPersona("register", key || null)}>{label}</button>
                          ))}
                        </div>
                        <TextField fullWidth variant="outlined" margin="normal" label="Tom de voz" value={p.tone || ""} onChange={(e) => setPersona("tone", e.target.value)} />
                      </>
                    ),
                  })}
                  {opt({ title: "Conduzir para a matrícula", text: "Responde a dúvida e termina com um próximo passo, sem pressão.", checked: p.guideSale !== false, onChange: (on) => setPersona("guideSale", on) })}
                  {opt({ icon: Users, title: "Transferir para humano", text: "Quando a pessoa pede um humano, o agente não sabe a resposta ou terminou de qualificar.", always: "Sempre ativo", open: true,
                    children: (
                      <>
                        <TextField select fullWidth variant="outlined" margin="dense" label="Quem assume a conversa" value={targetKind} onChange={(e) => setPersona("handoffTarget", { ...target, kind: e.target.value })}>
                          {HANDOFF_TARGETS.map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
                        </TextField>
                        {targetKind === "polo" && <p className={classes.hint}>Vai para a equipe do polo do lead, como definido em “Quem assume a conversa”, na central do agente.</p>}
                        {targetKind === "fila" && (
                          <TextField select fullWidth variant="outlined" margin="dense" label="Fila" value={target.queueId || ""} onChange={(e) => setPersona("handoffTarget", { ...target, kind: "fila", queueId: Number(e.target.value) })}
                            error={!target.queueId} helperText={target.queueId ? "Um atendente disponível da fila assume." : "Escolha a fila. Sem ela, vale a equipe do polo."}>
                            {queues.map((q) => (<MenuItem key={q.id} value={q.id}>{q.name}</MenuItem>))}
                          </TextField>
                        )}
                        {targetKind === "atendentes" && (
                          <TextField select fullWidth variant="outlined" margin="dense" label="Atendentes" value={(Array.isArray(target.userIds) ? target.userIds : []).map(Number)}
                            onChange={(e) => setPersona("handoffTarget", { ...target, kind: "atendentes", userIds: e.target.value.map(Number) })}
                            error={!(target.userIds || []).length} helperText={(target.userIds || []).length ? "Sorteia um dos escolhidos que esteja ativo. Se nenhum estiver, vale a equipe do polo." : "Escolha ao menos um atendente."}
                            SelectProps={{ multiple: true, renderValue: (sel) => users.filter((u) => sel.includes(Number(u.id))).map((u) => u.name).join(", ") }}>
                            {users.map((u) => (<MenuItem key={u.id} value={Number(u.id)}><Checkbox color="primary" size="small" checked={(target.userIds || []).map(Number).includes(Number(u.id))} />{u.name}</MenuItem>))}
                          </TextField>
                        )}
                        <TextField fullWidth variant="outlined" margin="dense" label="Mensagem ao passar para a equipe" value={v.handoffMessage || ""} onChange={(e) => set("handoffMessage", e.target.value)} />
                      </>
                    ) })}
                  {opt({
                    icon: Ban, title: "Limite de ofensas", text: "O agente responde com respeito e mantém o assunto. Ao chegar ao limite, passa a conversa para a equipe e para de responder. Só o número de ofensas é guardado, nunca a mensagem.", open: true,
                    children: (
                      <TextField type="number" variant="outlined" margin="dense" label="Passar para a equipe depois de (ofensas)" value={p.offenseLimit === undefined || p.offenseLimit === null ? 2 : p.offenseLimit}
                        onChange={(e) => setPersona("offenseLimit", e.target.value === "" ? "" : Number(e.target.value))} inputProps={{ min: 0, max: 10 }} style={{ maxWidth: 320, width: "100%" }}
                        helperText={offenseLimitOf(p) === 0 ? "Desligado: o agente nunca passa a conversa por isso." : "De 1 a 10. Use 0 para desligar."} />
                    ),
                  })}
                  {opt({ title: "Dividir mensagens longas", text: "Respostas longas saem em mensagens curtas, como uma pessoa escreveria.", checked: p.splitMessages !== false, onChange: (on) => setPersona("splitMessages", on) })}
                  {opt({ title: "Assinar com o nome do agente", text: "A resposta começa com o nome com que ele se apresenta.", checked: p.signMessages === true, onChange: (on) => setPersona("signMessages", on) })}
                  {opt({ title: "Respostas prontas da FAQ", text: "Envia o texto aprovado da FAQ sem consultar a IA. Gasta menos, mas não adapta a resposta.", checked: p.readyAnswers === true, onChange: (on) => setPersona("readyAnswers", on) })}
                  {opt({
                    title: "Retomada automática", text: idle.enabled ? "Envia uma mensagem quando o lead para de responder. Textos fixos, sem chamar a IA. Ligar desliga o “Encerrar quando a pessoa some”, em Configurações." : "Envia uma mensagem quando o lead para de responder. Textos fixos, sem chamar a IA.", checked: followOn, onChange: (on) => setFollow({ enabled: on }),
                    children: (
                      <>
                        <div className={classes.cadHead}>
                          <span className={classes.cadTitle}>Cadência de retomadas</span>
                          <span className={classes.pill} style={{ color: "#0369a1", background: "rgba(6,147,227,.10)" }}>{steps.length} {steps.length === 1 ? "retomada" : "retomadas"}</span>
                        </div>
                        {steps.map((s, i) => {
                          const hours = s.minutes >= 60 && s.minutes % 60 === 0;
                          const amount = hours ? s.minutes / 60 : s.minutes;
                          return (
                            <div key={i} className={classes.step}>
                              {i < steps.length - 1 && <span className={classes.stepLine} />}
                              <span className={classes.stepNum}>{i + 1}</span>
                              <div className={classes.stepCard}>
                                <div className={classes.stepTop}>
                                  <Bell size={17} strokeWidth={LINE} color="#0693e3" />
                                  <span style={{ flex: 1 }}>Retomada {i + 1}</span>
                                  {steps.length > 1 && <IconAction title={`Remover a retomada ${i + 1}`} onClick={() => setFollow({ steps: steps.filter((_, k) => k !== i) })}><Trash2 size={16} strokeWidth={LINE} /></IconAction>}
                                </div>
                                <div className={classes.wait}>
                                  <Clock size={17} strokeWidth={LINE} />
                                  <span>{i === 0 ? "Se não responder em" : "Se continuar sem resposta após"}</span>
                                  <TextField type="number" variant="outlined" size="small" value={amount} onChange={(e) => { const n = Number(e.target.value); setStep(i, { minutes: hours ? n * 60 : n }); }} inputProps={{ min: 1, "aria-label": `Tempo da retomada ${i + 1}` }} style={{ width: 90 }} />
                                  <TextField select variant="outlined" size="small" value={hours ? "h" : "m"} onChange={(e) => { const unit = e.target.value; setStep(i, { minutes: unit === "h" ? Math.max(1, Math.round(s.minutes / 60)) * 60 : s.minutes }); }} inputProps={{ "aria-label": `Unidade da retomada ${i + 1}` }} style={{ width: 120 }}>
                                    <MenuItem value="m">minutos</MenuItem>
                                    <MenuItem value="h">horas</MenuItem>
                                  </TextField>
                                </div>
                                <TextField fullWidth multiline rows={2} variant="outlined" margin="dense" label="Mensagem" value={s.message} onChange={(e) => setStep(i, { message: e.target.value })} inputProps={{ maxLength: 600 }} />
                              </div>
                            </div>
                          );
                        })}
                        <button type="button" className={classes.addStep} disabled={steps.length >= MAX_FOLLOW_UPS} onClick={() => setFollow({ steps: [...steps, { minutes: 120, message: "Ainda posso te ajudar com a sua matrícula?" }] })}>
                          <Plus size={16} strokeWidth={LINE} />{steps.length >= MAX_FOLLOW_UPS ? "Máximo de 3 retomadas" : "Adicionar retomada"}
                        </button>
                        <div className={classes.lastRow}>
                          <Info size={17} strokeWidth={LINE} />
                          <span style={{ flex: 1 }}>Se a última não for respondida</span>
                          <TextField select variant="outlined" size="small" value={follow.afterLast || "nada"} onChange={(e) => setFollow({ afterLast: e.target.value })} inputProps={{ "aria-label": "Se a última não for respondida" }} style={{ minWidth: 220, background: "var(--ui-surface, #fff)", borderRadius: 8 }}>
                            <MenuItem value="nada">Aguardar o lead</MenuItem>
                            <MenuItem value="equipe">Passar para a equipe</MenuItem>
                            <MenuItem value="encerrar">Encerrar o atendimento</MenuItem>
                          </TextField>
                        </div>
                        <p className={classes.hint}>Cada tempo vale de 5 minutos a 23 horas. As retomadas param quando o lead responde, pede para parar ou alguém assume, só saem nas 23 horas depois da última mensagem do lead e respeitam o horário da conexão. A Meta pode cobrar pela mensagem.</p>
                      </>
                    ),
                  })}
                  <div className={classes.group}>O que descobrir</div>
                  <p className={classes.hint} style={{ marginTop: -4 }}>O agente conversa até descobrir os campos obrigatórios. Com todos preenchidos, o lead é atualizado e a conversa vai para quem assume, com um resumo.</p>
<div className={classes.card}>
                    {slots.map((s, i) => (
                      <div key={s.key + i} className={classes.slot}>
                        <TextField style={{ flex: 1, minWidth: 0 }} margin="dense" label="O que descobrir" value={s.label} onChange={(e) => set("slots", slots.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
                        <FormControlLabel control={<Checkbox color="primary" checked={!!s.required} onChange={(e) => set("slots", slots.map((x, k) => (k === i ? { ...x, required: e.target.checked } : x)))} />} label="Obrigatório" />
                        <IconAction title="Remover este campo" disabled={slots.length <= 1} onClick={() => set("slots", slots.filter((_, k) => k !== i))}><Trash2 size={16} strokeWidth={LINE} /></IconAction>
                      </div>
                    ))}
                    <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                      <Button size="small" variant="outlined" startIcon={<Plus size={15} strokeWidth={LINE} />} onClick={() => set("slots", [...slots, { key: `campo_${slots.length + 1}`, label: "", required: false }])} disabled={slots.length >= 10}>Adicionar campo</Button>
                      <Button size="small" variant="outlined" startIcon={<RotateCcw size={15} strokeWidth={LINE} />} onClick={() => set("slots", null)}>Voltar ao padrão</Button>
                    </div>
                  </div>
                </>
              )}

              {section === "ferramentas" && (
                <>
                  <h2 className={classes.h}>Ferramentas internas</h2>
                  <p className={classes.lead}>Cada ação que o agente pode fazer no sistema, com a sua chave. O que estiver desligado ele não consegue fazer, mesmo que a pessoa peça. Nenhuma ferramenta apaga dados. Ligue só o necessário.</p>
                  <div className={classes.card} aria-live="polite">
                    <div className={classes.cardTitle}>{watching ? "Neste modo o agente só lê" : "Este agente pode"}</div>
                    {watching ? (
                      <div className={classes.cardText}>Em “Só acompanha” as consultas servem para a nota da equipe: nada é enviado ou encerrado. O CRM só muda com “Gravar no CRM o que perceber”, em Editar agente.</div>
                    ) : (
                      <div className={classes.chips}>
                        {allowed.map((label) => <span key={label} className={classes.pill} style={{ color: "#0369a1", background: "rgba(6,147,227,.10)" }}>{label}</span>)}
                      </div>
                    )}
                  </div>
                  <div className={classes.group}>Consultar</div>
                  {opt({ icon: Search, title: "Buscar cursos", text: "Consulta o catálogo: nível, modalidade, duração e mensalidade de tabela.", checked: toolOn("buscar_curso"), onChange: (on) => setTool("buscar_curso", on) })}
                  {opt({ icon: MapPin, title: "Listar polos", text: "Consulta os polos ativos, com cidade e estado.", checked: toolOn("listar_polos"), onChange: (on) => setTool("listar_polos", on) })}
                  {opt({ icon: Calculator, title: "Estimar bolsa", text: "Calcula uma estimativa com o percentual que o aluno informar. Não é oferta.", checked: p.simulateScholarship === true, onChange: (on) => setPersona("simulateScholarship", on) })}
                  <div className={classes.group}>Agir no CRM</div>
                  {opt({ icon: Save, title: "Salvar os dados do lead", text: "Guarda no cadastro o que a pessoa informou (nome, cidade, curso). É assim que o agente qualifica.", always: watching ? "Só anota" : "Obrigatória" })}
                  {opt({
                    icon: Tag, title: "Colocar etiqueta no lead", text: "Só as etiquetas que você escolher. Útil para marcar interesse, curso ou urgência.", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("colocar_etiqueta"), onChange: (on) => setTool("colocar_etiqueta", on),
                    children: !watching && toolOn("colocar_etiqueta") ? (
                      <TextField select fullWidth variant="outlined" margin="dense" label="Etiquetas que o agente pode colocar" value={toolTagIds} onChange={(e) => setPersona("toolTags", e.target.value.map((tid) => ({ id: Number(tid), name: (tags.find((t) => Number(t.id) === Number(tid)) || {}).name || "" })))}
                        helperText={tags.length ? "Até 20. O agente não consegue usar nenhuma outra etiqueta." : "Nenhuma etiqueta cadastrada ainda."}
                        SelectProps={{ multiple: true, renderValue: (sel) => tags.filter((t) => sel.includes(Number(t.id))).map((t) => t.name).join(", ") }}>
                        {tags.map((t) => (<MenuItem key={t.id} value={Number(t.id)}><Checkbox color="primary" size="small" checked={toolTagIds.includes(Number(t.id))} />{t.name}</MenuItem>))}
                      </TextField>
                    ) : null,
                  })}
                  {opt({ icon: Tag, title: "Tirar etiqueta do lead", text: "Só as etiquetas da lista acima. Útil para tirar uma marcação que deixou de valer.", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("tirar_etiqueta"), onChange: (on) => setTool("tirar_etiqueta", on),
                    children: !watching && toolOn("tirar_etiqueta") && !toolTagIds.length ? <p className={classes.hint}>Escolha as etiquetas em “Colocar etiqueta no lead”. A lista vale para as duas.</p> : null })}
                  {opt({ icon: UserPlus, title: "Criar lead", text: "Cria o lead no CRM quando a conversa ainda não tem um, na primeira etapa do funil, com o consultor dono do número.", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("criar_lead"), onChange: (on) => setTool("criar_lead", on) })}
                  {opt({
                    icon: Pencil, title: "Corrigir dados do lead", text: "Troca um dado que já estava preenchido quando a pessoa corrige (por exemplo, o e-mail). Só os campos que você escolher.", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("atualizar_lead"), onChange: (on) => setTool("atualizar_lead", on),
                    children: !watching && toolOn("atualizar_lead") ? (
                      <TextField select fullWidth variant="outlined" margin="dense" label="Campos que o agente pode corrigir" value={leadFields} onChange={(e) => setPersona("leadFields", e.target.value)}
                        error={!leadFields.length} helperText={leadFields.length ? "Os outros campos o agente só preenche quando estão vazios." : "Escolha ao menos um campo."}
                        SelectProps={{ multiple: true, renderValue: (sel) => LEAD_FIELD_CHOICES.filter(([k]) => sel.includes(k)).map(([, label]) => label).join(", ") }}>
                        {LEAD_FIELD_CHOICES.map(([k, label]) => (<MenuItem key={k} value={k}><Checkbox color="primary" size="small" checked={leadFields.includes(k)} />{label}</MenuItem>))}
                      </TextField>
                    ) : null,
                  })}
                  {opt({
                    icon: MoveRight, title: "Mover o lead de etapa", text: "Só para a frente, dentro do mesmo funil e para as etapas que você escolher. Nunca para Matriculado nem para uma etapa de ganho.", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("mover_etapa"), onChange: (on) => setTool("mover_etapa", on),
                    children: !watching && toolOn("mover_etapa") ? (
                      <TextField select fullWidth variant="outlined" margin="dense" label="Etapas para onde o agente pode mover" value={toolStageIds} onChange={(e) => setPersona("toolStages", e.target.value.map((sid) => ({ id: Number(sid), name: (stages.find((st) => Number(st.id) === Number(sid)) || {}).name || "" })))}
                        error={!toolStageIds.length} helperText={openStages.length ? "Até 30. A matrícula continua com a equipe." : "Nenhuma etapa aberta disponível."}
                        SelectProps={{ multiple: true, renderValue: (sel) => openStages.filter((st) => sel.includes(Number(st.id))).map((st) => st.name).join(", ") }}>
                        {openStages.map((st) => (<MenuItem key={st.id} value={Number(st.id)}><Checkbox color="primary" size="small" checked={toolStageIds.includes(Number(st.id))} />{st.name}</MenuItem>))}
                      </TextField>
                    ) : null,
                  })}
                  {opt({ icon: ListChecks, title: "Criar tarefa", text: "Cria uma tarefa para o consultor responsável pelo lead, por exemplo para ligar ou mandar um documento.", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("criar_tarefa"), onChange: (on) => setTool("criar_tarefa", on) })}
                  {opt({ icon: StickyNote, title: "Adicionar nota ao lead", text: "Registra no histórico do lead um resumo do que a pessoa contou.", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("adicionar_nota"), onChange: (on) => setTool("adicionar_nota", on) })}
                  <div className={classes.group}>Conversa</div>
                  {opt({ icon: Users, title: "Passar para a equipe", text: "Quando a pessoa pede um humano, o agente não sabe a resposta ou terminou de qualificar. A mensagem e quem assume ficam em Comportamentos.", always: watching ? "Desligada neste modo" : "Sempre ativa" })}
                  {opt({
                    icon: CheckCircle2, title: "Encerrar o atendimento sozinho", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("encerrar_atendimento"), onChange: (on) => setTool("encerrar_atendimento", on),
                    text: "Quando a dúvida foi resolvida e a pessoa se despede, o agente responde com uma despedida curta e encerra a conversa, com o motivo no histórico e no lead. Também pode passar a conversa para a equipe por conta própria.",
                  })}
                  <div className={classes.group}>Fluxos que o agente pode iniciar</div>
                  {watching ? <div className={classes.card}><div className={classes.cardText}>Em “Só acompanha” o agente não inicia fluxos.</div></div> : <div className={classes.card}><FunctionsTab value={v.functions} onChange={(list) => set("functions", list)} /></div>}
                </>
              )}

              {section === "interacoes" && (
                <>
                  <h2 className={classes.h}>Interações</h2>
                  <p className={classes.lead}>Compromissos que o agente marca com a pessoa. Cada um vira uma tarefa com data no CRM.</p>

                  {opt({
                    icon: CalendarClock, title: "Marcar ligação, visita ou demonstração", always: watching ? "Desligada neste modo" : undefined, checked: toolOn("agendar_horario"), onChange: (on) => setTool("agendar_horario", on),
                    text: "Pergunta o dia e depois o horário, uma coisa por vez, e só confirma ao lead o que ficou gravado.", open: true,
                    children: (
                      <>
                        <div className={classes.cardTitle} style={{ fontSize: 13.5 }}>Horários aceitos</div>
                        {hours.loading ? <div className="ui-skeleton" style={{ height: 40, borderRadius: 8, marginTop: 6 }} />
                          : hours.failed ? <p className={classes.hint} role="alert">Não foi possível carregar o horário de atendimento.</p>
                            : <p className={classes.hint} style={{ whiteSpace: "pre-line" }}>{hours.text || "Sem horário de atendimento definido: o agente não marca horários."}</p>}
                        {!hours.loading && !hours.failed && <p className={classes.hint}>{hours.custom ? "Horário próprio da empresa" : "Horário padrão"}, no fuso da empresa. Para mudar, vá em Configurações do sistema, Horário e atendimento.</p>}
                        <div className={classes.cardTitle} style={{ fontSize: 13.5, marginTop: 8 }}>Quem recebe</div>
                        <p className={classes.hint}>O consultor responsável pelo lead recebe a tarefa com a data e a hora combinadas.</p>
                      </>
                    ),
                  })}
                </>
              )}

              {section === "conhecimento" && agent && (
                <>
                  <h2 className={classes.h}>Base de conhecimento</h2>
                  <p className={classes.lead}>Textos, PDFs e perguntas frequentes que o agente usa para responder. O que entra aqui vale na hora, sem precisar publicar.</p>
                  <KbTab agentId={agent.id} />
                </>
              )}

              {section === "instrucoes" && (
                <>
                  <h2 className={classes.h}>Instruções</h2>
                  <p className={classes.lead}>O texto que orienta o agente em toda conversa. Use os botões para começar cada parte e confira se o que pede bate com as ferramentas ligadas.</p>
                  <div className={classes.card}>
                    <div className={classes.chips}>
                      {INSTRUCTION_BLOCKS.map(([title, guide]) => (<button key={title} type="button" className={classes.chip} onClick={() => addBlock(title, guide)}><Plus size={14} strokeWidth={LINE} />{title}</button>))}
                    </div>
                    <TextField fullWidth multiline minRows={14} variant="outlined" margin="dense" label="Instruções" value={v.systemPrompt || ""} onChange={(e) => set("systemPrompt", e.target.value)} inputProps={{ style: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13.5, lineHeight: 1.55 } }} error={promptLength > INSTRUCTIONS_MAX} />
                    <div className={classes.counter} style={{ color: promptLength > INSTRUCTIONS_MAX ? "#dc2626" : undefined }}>{promptLength.toLocaleString("pt-BR")} / 15.000 caracteres</div>
                  </div>
                  <div className={classes.card}>
                    <div className={classes.grid}>
                      <TextField multiline rows={5} variant="outlined" margin="dense" label="Regras do atendimento (uma por linha)" value={p.rules || ""} onChange={(e) => setPersona("rules", e.target.value)} />
                      <TextField multiline rows={5} variant="outlined" margin="dense" label="Nunca fazer (uma por linha)" value={p.forbidden || ""} onChange={(e) => setPersona("forbidden", e.target.value)} />
                    </div>
                    <p className={classes.hint}>As regras fixas do sistema continuam valendo: uma pergunta por vez, sem emojis e nunca inventar valor, bolsa ou prazo.</p>
                  </div>
                </>
              )}

              {section === "analises" && agent && (
                <>
                  <h2 className={classes.h}>{i18n.t("agentes.analises.title")}</h2>
                  <p className={classes.lead}>{i18n.t("agentes.analises.lead")}</p>
                  <AnalysesTab agentId={agent.id} />
                  <div className={classes.group}>Consumo e limite</div>
                  <UsageTab agentId={agent.id} model={agent.model} />
                </>
              )}

            </div>
          </div>
        </div>
      </div>
      {!isNew && agent && (
        <Drawer anchor="right" open={testing} onClose={() => setTesting(false)} PaperProps={{ style: { width: "min(560px, 100vw)" } }}>
          <div className={classes.testHead}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className={classes.cardTitle}>Testar o agente</div>
              <div className={classes.cardText}>Usa o que está na tela agora, sem salvar. Nada é enviado a leads.</div>
            </div>
            <IconAction title="Fechar o teste" onClick={() => setTesting(false)}><X size={18} strokeWidth={LINE} /></IconAction>
          </div>
          <div className={classes.testBody}>{testing && <TestTab agentId={agent.id} draft={draftOnScreen()} />}</div>
        </Drawer>
      )}
      {!isNew && agent && <HistoryDialog open={showHistory} agentId={agent.id} onClose={() => setShowHistory(false)} onRestored={() => { setShowHistory(false); load(); }} />}
    </MainContainer>
  );
};

export default AgentStudio;
