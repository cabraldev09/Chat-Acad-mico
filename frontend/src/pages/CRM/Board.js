import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useHistory, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Button, TextField, MenuItem, InputAdornment, Dialog, DialogTitle, DialogContent, DialogActions,
  Typography, makeStyles, ButtonGroup, Chip, Table, TableHead, TableRow, TableCell, TableBody, Paper, Menu, IconButton, Drawer, useMediaQuery, Tooltip,
} from "@material-ui/core";
import { MonitorCheck, Search, Plus, Upload, FilePlus2, LayoutGrid, List, BadgeCheck, Rocket, Hourglass, Flame, MoreHorizontal, SlidersHorizontal, Zap, Info, Save, Pin, Play, Settings2, Eye, ClipboardList, MapPin, X, Copy } from "lucide-react";
import { format, parseISO } from "date-fns";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import Title from "../../components/Title";
import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager as isManagerUser } from "../../utils/access";
import toastError from "../../errors/toastError";
import openSocket from "../../services/socket-io";
import LeadDrawer, { LostDialog } from "./LeadDrawer";
import LeadFields from "./LeadFields";
import EnrollDialog from "./EnrollDialog";
import ImportDialog from "./ImportDialog";
import StandaloneProposals from "./StandaloneProposals";
import { activePipelines, defaultPipeline, usePipelineChoice } from "./pipelines";
import { useCrmOptions, SourceIcon, ScoreRing, OwnerAvatar, StagePill, ago, short, isOverdue, burst } from "./shared";
import { tint } from "../../utils/color";
import { NEXT_LABEL, TEMP_COLOR, TEMP_LABEL } from "../../utils/commercial";
import { putStage } from "./moveStage";
import CourseSelect from "../../components/CourseSelect";
import {
  cardOf, staleDaysOf, LeadPhoto, LastMessage, NextStepChip, NextTaskLine, nextTaskText, QuickTaskDialog, SaveQueueDialog, ManageQueuesDialog, PRESET_QUEUES, QUEUE_KEYS, queueFilters, sameFilters, startRun, winColor, winText,
} from "./CardKit";

// 2026-11-01 → 01/11/2026
const brDay = (v) => (v ? String(v).split("-").reverse().join("/") : "");

const useStyles = makeStyles((theme) => ({
  funnelSelect: { "& .MuiOutlinedInput-root": { height: 36, borderRadius: 10 }, [theme.breakpoints.down("xs")]: { minWidth: "0 !important", flex: "1 1 140px" } },
  filters: { display: "flex", gap: theme.spacing(1), flexWrap: "wrap", marginBottom: theme.spacing(1.5) },
  // on the phone: the search and a "Filtros" button on one line; the filters open in a sheet from the bottom
  periodRow: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: theme.spacing(1), marginBottom: theme.spacing(1), fontSize: 13.5, color: theme.palette.text.secondary },
  phoneBar: { display: "flex", gap: theme.spacing(1), alignItems: "stretch", marginBottom: theme.spacing(1), "& > :first-child": { flex: 1, minWidth: 0 } },
  filterBtn: { flex: "none", minHeight: 40, textTransform: "none", fontWeight: 600, borderRadius: 10, whiteSpace: "nowrap" },
  sheet: { borderRadius: "18px 18px 0 0", padding: theme.spacing(2, 2, "calc(16px + env(safe-area-inset-bottom))"), maxHeight: "85vh", display: "grid", gap: theme.spacing(1.5) },
  sheetHead: { display: "flex", alignItems: "center", gap: 8, "& h2": { margin: 0, fontSize: 17, fontWeight: 700, flex: 1 } },
  // the stages as chips: a tap jumps to the column (the columns slide sideways on the phone)
  stageChips: { display: "flex", gap: 6, overflowX: "auto", margin: theme.spacing(0, 0, 1), paddingBottom: 2, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } },
  stageChip: {
    flex: "none", display: "inline-flex", alignItems: "center", gap: 6, minHeight: 36, padding: "0 12px", borderRadius: 999, font: "inherit", fontSize: 13, fontWeight: 600,
    color: theme.palette.text.primary, background: theme.palette.cards.background, border: theme.border.divider, cursor: "pointer",
    "&[aria-current=true]": { borderColor: theme.palette.accent.main, boxShadow: `0 0 0 1px ${theme.palette.accent.main}` },
    "&:focus-visible": { outline: `2px solid ${theme.palette.accent.main}`, outlineOffset: 2 },
  },
  board: {
    display: "grid", gap: theme.spacing(1.5), alignItems: "stretch", gridAutoRows: "min-content", flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", paddingBottom: theme.spacing(2), ...theme.scrollbarStyles,
    // the phone: one stage at a time, sliding sideways (the stages one under the other made an endless page)
    [theme.breakpoints.down("xs")]: {
      display: "flex", overflowX: "auto", overflowY: "hidden", scrollSnapType: "x mandatory", gap: theme.spacing(1.25),
      padding: theme.spacing(0, 0, 2), overscrollBehaviorX: "contain",
    },
  },
  col: {
    background: theme.palette.type === "dark" ? "#0a1424" : "#d9e2ef", borderRadius: 14, padding: theme.spacing(1),
    display: "flex", flexDirection: "column", gap: theme.spacing(1), border: "1px solid transparent",
    transition: "border-color .15s, background .15s, box-shadow .2s",
    [theme.breakpoints.down("xs")]: { flex: "0 0 86%", scrollSnapAlign: "start", minWidth: 0 },
  },
  colOver: { borderColor: theme.palette.accent.main, boxShadow: `0 0 0 3px ${theme.palette.accent.main}26`, background: theme.palette.action.selected },
  colHead: { display: "flex", alignItems: "center", gap: 8, padding: theme.spacing(0.5, 0.75) },
  dot: { width: 9, height: 9, borderRadius: "50%", flex: "none" },
  colName: { fontWeight: 600, fontSize: 13.5, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  count: { fontSize: 12, fontWeight: 600, color: theme.palette.text.secondary, background: theme.palette.cards.background, borderRadius: 999, padding: "1px 8px", border: theme.border.divider },
  colBody: {
    display: "flex", flexDirection: "column", gap: theme.spacing(1), maxHeight: "calc(100vh - 330px)", minHeight: 40, overflowY: "auto", overflowX: "hidden", ...theme.scrollbarStyles,
    [theme.breakpoints.down("xs")]: { maxHeight: "calc(100dvh - 300px)" },
  },
  card: {
    background: theme.palette.cards.background, border: theme.border.divider, borderRadius: 12, padding: theme.spacing(1.25),
    // a card never shrinks to fit the column: a full column scrolls, and the chips of one card never slide under the next one
    flexShrink: 0,
    cursor: "grab", display: "grid", gap: 8, animation: "pop-in .25s var(--ease-out) both",
    transition: "transform .18s var(--ease-out), box-shadow .2s, border-color .2s",
    "&:hover": { transform: "translateY(-2px)", borderColor: theme.palette.accent.main, boxShadow: "0 8px 20px -10px rgba(11,66,121,.4)" },
    "&:active": { cursor: "grabbing" },
    [theme.breakpoints.down("xs")]: { padding: theme.spacing(1, 1.25), gap: 6 },
  },
  cardDragging: { opacity: 0.45, transform: "rotate(-1.5deg) scale(.98)" },
  cardTop: { display: "flex", alignItems: "center", gap: 8 },
  cardName: { fontWeight: 600, fontSize: 14, lineHeight: 1.25, flex: 1, minWidth: 0, overflowWrap: "anywhere" },
  cardCourse: { fontSize: 12.5, color: theme.palette.text.secondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  // the chips wrap onto a second line instead of being cut ("Out…", "Quer r…"): every one stays readable
  cardFoot: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 12, color: theme.palette.text.secondary, minWidth: 0 },
  chip: { display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 999, padding: "1px 8px", fontSize: 11.5, fontWeight: 500, background: theme.palette.action.selected, whiteSpace: "nowrap", minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" },
  chipLate: { background: "rgba(220,38,38,.12)", color: "#dc2626" },
  chipHot: { background: "rgba(254,248,76,.45)", color: "#6b5d00" },
  chipPaid: { background: "rgba(22,163,74,.14)", color: "#15803d" },
  more: { font: "inherit", fontSize: 12.5, color: theme.palette.text.secondary, textAlign: "center", cursor: "pointer", padding: 8, minHeight: 36, border: 0, background: "transparent", borderRadius: 8, "&:hover": { color: theme.palette.text.primary }, "&:focus-visible": { outline: `2px solid ${theme.palette.accent.main}` } },
  empty: { fontSize: 12.5, color: theme.palette.text.secondary, textAlign: "center", padding: theme.spacing(2, 1), border: `1px dashed ${theme.palette.divider}`, borderRadius: 10 },
  // while a card is dragged every stage is one drop away, whatever the scroll of the board (a stage far above or below the card)
  dropBar: {
    gridColumn: "1 / -1", position: "sticky", top: 0, zIndex: 5, height: 0, overflow: "visible" },
  dropBarIn: { display: "flex", alignItems: "center", gap: theme.spacing(0.75), flexWrap: "wrap",
    padding: theme.spacing(0.75, 1), borderRadius: 12, background: theme.palette.type === "dark" ? "#0f1d33" : "#ffffff",
    border: `1px solid ${theme.palette.accent.main}`, boxShadow: "0 10px 24px -14px rgba(11,66,121,.55)", animation: "pop-in .2s var(--ease-out) both",
  },
  dropLabel: { fontSize: 12, fontWeight: 600, color: theme.palette.text.secondary, marginRight: 4 },
  dropChip: {
    display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 999, padding: "5px 12px", fontSize: 12.5, fontWeight: 600, cursor: "copy",
    border: "1px solid transparent", background: theme.palette.action.selected, transition: "transform .12s, box-shadow .12s, border-color .12s",
  },
  dropChipOver: { transform: "scale(1.06)", borderColor: theme.palette.accent.main, boxShadow: `0 0 0 3px ${theme.palette.accent.main}30` },
  cardMenu: { marginRight: -6, marginTop: -4, padding: 4, color: theme.palette.text.secondary },
  // the saved queues ("Filas"): one line of chips that slides sideways when it does not fit
  queues: { display: "flex", alignItems: "center", gap: 6, overflowX: "auto", margin: theme.spacing(0, 0, 1), paddingBottom: 2, scrollbarWidth: "thin" },
  queueChip: {
    flex: "none", display: "inline-flex", alignItems: "center", gap: 6, minHeight: 32, padding: "0 12px", borderRadius: 999, font: "inherit", fontSize: 12.5, fontWeight: 600,
    color: theme.palette.text.primary, background: theme.palette.cards.background, border: theme.border.divider, cursor: "pointer", whiteSpace: "nowrap",
    "&[aria-pressed=true]": { color: "#fff", background: theme.palette.accent.main, borderColor: theme.palette.accent.main },
    "&:focus-visible": { outline: `2px solid ${theme.palette.accent.main}`, outlineOffset: 2 },
  },
  queueLabel: { flex: "none", fontSize: 12, fontWeight: 600, color: theme.palette.text.secondary, marginRight: 2 },
  queueAction: { flex: "none", minHeight: 32, textTransform: "none", fontWeight: 600, borderRadius: 999, whiteSpace: "nowrap" },
  tableWrap: { flex: 1, overflowY: "auto", overflowX: "auto", ...theme.scrollbarStyles, "& table": { minWidth: 760 } },
}));

// drawn again only when its own lead, column or drag state changes (the board has hundreds of cards: a drag over one column redrew them all)
const LeadCard = React.memo(({ lead, stage, card, onOpen, onDragStart, onDragEnd, dragging, onMenu, onClaim, onSchedule }) => {
  const classes = useStyles();
  const show = (key) => card.fields.includes(key);
  const stale = staleDaysOf(lead, stage);
  const proposal = lead.proposalStatus ? (lead.proposalViewedAt ? "Proposta vista" : "Proposta enviada") : null;
  const form = lead.formSubmittedAt ? "Ficha preenchida" : lead.formSentAt ? "Ficha enviada" : null;
  return (
    <div className={`${classes.card} ${dragging ? classes.cardDragging : ""}`}  draggable={!lead.inQueue} role="button" tabIndex={0} aria-label={`Abrir o lead ${lead.name}`}
      onClick={() => onOpen(lead)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpen(lead); } }}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(lead.id)); e.dataTransfer.effectAllowed = "move"; setTimeout(() => onDragStart(lead), 0); }} onDragEnd={onDragEnd}>
      <div className={classes.cardTop}>
        <LeadPhoto lead={lead} card={card} />
        <div className={classes.cardName}>{lead.name}</div>
        <ScoreRing value={lead.score} />
        {onMenu && !lead.inQueue && (
          <IconButton size="small" className={classes.cardMenu} aria-label="Mover para outra etapa" title="Mover para outra etapa"
            onClick={(e) => { e.stopPropagation(); onMenu(lead, e.currentTarget); }} onDragStart={(e) => e.preventDefault()} draggable={false}>
            <MoreHorizontal size={16} />
          </IconButton>
        )}
      </div>
      {lead.inQueue && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className={`${classes.chip} ${classes.chipHot}`} title="Ninguém assumiu este lead ainda: o primeiro que assumir atende">Na fila comum</span>
          {onClaim && <Button size="small" variant="contained" color="primary" disableElevation style={{ minHeight: 30, textTransform: "none", fontWeight: 600 }}
            onClick={(e) => { e.stopPropagation(); onClaim(lead); }} onDragStart={(e) => e.preventDefault()}>Assumir</Button>}
        </div>
      )}
      {card.lastMessage && !lead.inQueue && <LastMessage lead={lead} />}
      {lead.city && (lead.inQueue || show("city")) && <div className={classes.cardCourse}><MapPin size={12} style={{ verticalAlign: -2, marginRight: 4 }} />{lead.city}{lead.state ? `/${lead.state}` : ""}</div>}
      {show("course") && lead.course && <div className={classes.cardCourse}>{lead.course.name}{lead.course.modality ? ` · ${lead.course.modality}` : ""}</div>}
      {show("tags") && lead.tags && lead.tags.length > 0 && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {lead.tags.slice(0, 3).map((t) => (<span key={t.id} className={classes.chip} style={{ background: t.color, color: "#fff" }}>{t.name}</span>))}
        </div>
      )}
      <div className={classes.cardFoot}>
        {/* an enrolled student is past "where did it come from" and "wants to enrol": only what still matters is shown */}
        {show("source") && !lead.wonAt && <span className={classes.chip} title={`Origem: ${lead.source}`}><SourceIcon source={lead.source} size={12} />{lead.source}</span>}
        {show("temperature") && lead.commercial && lead.commercial.temperature && (
          <span className={classes.chip} style={{ background: `${TEMP_COLOR[lead.commercial.temperature]}22`, color: TEMP_COLOR[lead.commercial.temperature] }}
            title={`Agente de IA: lead ${(TEMP_LABEL[lead.commercial.temperature] || "").toLowerCase()}, pontuação ${lead.commercial.commercialScore}${lead.commercial.nextAction ? `. Próxima ação: ${NEXT_LABEL[lead.commercial.nextAction] || lead.commercial.nextAction}` : ""}`}>
            <Flame size={12} />{TEMP_LABEL[lead.commercial.temperature]} · {lead.commercial.commercialScore}
          </span>
        )}
        {show("chance") && lead.winChance !== null && lead.winChance !== undefined && !lead.wonAt && (
          <span className={classes.chip} style={{ background: "transparent", border: "1px solid currentColor", color: winColor(lead.winChance) }} title={`Chance de matrícula: ${lead.winChance}%${winText(lead) ? `. ${winText(lead)}` : ""}`}>
            {lead.winChance}% de chance
          </span>
        )}
        {show("proposal") && proposal && <span className={classes.chip} title={lead.proposalViewedAt ? `O lead abriu a proposta em ${format(parseISO(lead.proposalViewedAt), "dd/MM HH:mm")}` : "Proposta enviada, ainda não aberta"}><Eye size={12} />{proposal}</span>}
        {show("form") && form && <span className={`${classes.chip} ${lead.formSubmittedAt ? classes.chipPaid : ""}`} title="Ficha de matrícula"><ClipboardList size={12} />{form}</span>}
        {lead.commercial && lead.commercial.readyForProposal && !lead.wonAt && <span className={`${classes.chip} ${classes.chipHot}`} title="O agente de IA já levantou tudo: falta a proposta do consultor">Pronto para proposta</span>}
        {lead.commercial && lead.commercial.readyForConsultant && !lead.commercial.readyForProposal && !lead.wonAt && <span className={`${classes.chip} ${classes.chipHot}`} title="Qualificado pelo agente de IA, com as dúvidas respondidas: o consultor pode chamar">Pronto para o consultor</span>}
        {lead.affiliate && <span className={`${classes.chip} ${classes.chipHot}`} title={`Indicado pelo afiliado ${lead.affiliate.name}`}>Afiliado: {String(lead.affiliate.name || "").split(" ")[0]}</span>}
        {/* a lead of an open column without contact for the days of the column, and nothing planned, is cooling down (the same rule as the Painel) */}
        {stale && (
          <span className={`${classes.chip} ${stale.late ? classes.chipLate : ""}`} style={stale.late ? undefined : { background: "rgba(217,119,6,.14)", color: "#b45309" }} title={`Sem contato há ${stale.days} dias (esta etapa esfria em ${stale.limit}): retome a conversa`}>
            <Hourglass size={12} />Parado há {stale.days} dias
          </span>
        )}
        {lead.slaAlertedAt && !lead.firstContactAt && (
          <span className={`${classes.chip} ${classes.chipLate}`} title="Este lead novo passou do tempo de resposta e ainda não foi atendido">
            <Hourglass size={12} />Sem resposta
          </span>
        )}
        {!lead.wonAt && lead.decisionTimeline === "Quer matricular agora" && (
          <span className={`${classes.chip} ${classes.chipHot}`} title="Quer matricular agora"><Rocket size={12} />Quer matricular</span>
        )}
        {lead.payments && lead.payments.length > 0 && (
          <span className={`${classes.chip} ${classes.chipPaid}`} title="Taxa de matrícula paga"><BadgeCheck size={12} />Taxa paga</span>
        )}
        {lead.onboardingStatus && lead.onboardingStatus !== "none" && (
          <span className={`${classes.chip} ${lead.onboardingStatus === "done" ? classes.chipPaid : ""}`} title="Situação da ambientação com o tutor">
            <MonitorCheck size={12} />{{ pending: "Aguarda tutor", started: "Em ambientação", done: "Ambientado" }[lead.onboardingStatus]}
          </span>
        )}
        {/* the next step: every lead of an open column has one, or the card asks for it */}
        {!lead.inQueue && stage && stage.type === "open" && !lead.wonAt && <NextStepChip lead={lead} onSchedule={onSchedule} />}
        <span style={{ flex: 1 }} />
        <span title={`Último contato ${ago(lead.lastContactAt || lead.createdAt)}`} style={{ whiteSpace: "nowrap" }}>{short(lead.lastContactAt || lead.createdAt)}</span>
        <OwnerAvatar owner={lead.owner} />
      </div>
      {!lead.inQueue && stage && stage.type === "open" && !lead.wonAt && <NextTaskLine lead={lead} />}
    </div>
  );
});

const NewLeadDialog = ({ open, onClose, ctx, onCreated }) => {
  const [lead, setLead] = useState({ source: "WhatsApp" });
  useEffect(() => { if (open) setLead({ source: "WhatsApp" }); }, [open]);
  const save = async () => {
    try {
      const { data } = await api.post("/leads", { ...lead, tagIds: undefined });
      if (lead.tagIds && lead.tagIds.length) await api.put(`/leads/${data.lead.id}`, { tagIds: lead.tagIds });
      toast.success(data.created ? "Lead criado" : "Esse contato já existia — dados atualizados");
      onCreated(data.lead.id);
      onClose();
    } catch (err) { toastError(err); }
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth scroll="paper">
      <DialogTitle>Novo lead</DialogTitle>
      <DialogContent><LeadFields lead={lead} onChange={setLead} {...ctx} /></DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={!lead.name || (!lead.phone && !lead.email)}>Criar lead</Button>
      </DialogActions>
    </Dialog>
  );
};

const Board = () => {
  const classes = useStyles();
  const history = useHistory();
  const location = useLocation();
  const ctx = useCrmOptions();
  const { user } = useContext(AuthContext);
  // the funnel shown (the board shows one; the list may show all of them)
  const funnels = activePipelines(ctx.pipelines);
  const [pipelineId, setPipelineId] = usePipelineChoice(ctx.pipelines);
  // a period in the address opens the list (the leads of that period, newest first)
  const [view, setView] = useState(() => (new URLSearchParams(location.search).get("from") ? "list" : "board"));
  const phone = useMediaQuery((t) => t.breakpoints.down("xs"));
  const [sheet, setSheet] = useState(false);
  const [current, setCurrent] = useState(null);
  // every filter comes from the address, so a link (or a saved queue) opens the same leads; from/to: the leads that came in a period
  const [filters, setFilters] = useState(() => {
    const q = new URLSearchParams(location.search);
    const out = {};
    QUEUE_KEYS.forEach((k) => { out[k] = q.get(k) || ""; });
    const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "");
    return { ...out, from: day(out.from), to: day(out.to) };
  });
  const [card, setCard] = useState(cardOf(null));
  const [scheduleFor, setScheduleFor] = useState(null);
  // the saved queues: the person's own (preferences) and the team's (shared by the management)
  const [mine, setMine] = useState([]);
  const [team, setTeam] = useState([]);
  const [saveOpen, setSaveOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const manager = isManagerUser(user);
  const [board, setBoard] = useState(null);
  const [list, setList] = useState({ leads: [], count: 0 });
  const [openId, setOpenId] = useState(Number(new URLSearchParams(location.search).get("lead")) || null);
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const [moveMenu, setMoveMenu] = useState(null);
  const boardRef = useRef(null);
  const pointer = useRef({ x: 0, y: 0 });
  const [newOpen, setNewOpen] = useState(false);
  const [avulsas, setAvulsas] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [lostFor, setLostFor] = useState(null);
  const [enrollFor, setEnrollFor] = useState(null);
  // a lead of the common queue (nobody assumed it yet): the card opens a small sheet with "Assumir", not the whole file
  const [queueFor, setQueueFor] = useState(null);
  // the handlers of the cards never change (they read the latest state through this ref), so the memoized cards stay as they are
  const cardLatest = useRef({});
  const cardOpen = useCallback((l) => (l.inQueue ? setQueueFor(l) : setOpenId(l.id)), []);
  const cardClaim = useCallback((l) => cardLatest.current.claim(l), []);
  const cardMenu = useCallback((lead, el) => setMoveMenu({ lead, el }), []);
  const cardDragEnd = useCallback(() => { setDrag(null); setOver(null); }, []);
  const [claiming, setClaiming] = useState(false);
  const timer = useRef(null);

  const params = useCallback(() => {
    const p = {};
    Object.entries(filters).forEach(([k, v]) => { if (v) p[k] = v; });
    if (pipelineId) p.pipelineId = pipelineId;
    return p;
  }, [filters, pipelineId]);

  const load = useCallback(async () => {
    try {
      if (view === "board") {
        const { data } = await api.get("/crm/board", { params: params() });
        setBoard(data.stages);
        setCard(cardOf(data.card));
      } else {
        const { data } = await api.get("/leads", { params: { ...params(), limit: 100 } });
        setList(data);
      }
    } catch (err) { toastError(err); }
  }, [params, view]);

  useEffect(() => { const t = setTimeout(load, filters.search ? 350 : 0); return () => clearTimeout(t); }, [load, filters.search]);

  // the lead left the queue (somebody assumed it): its card leaves the screen at once, without reloading
  const dropFromScreen = useCallback((leadId) => {
    setBoard((prev) => prev && prev.map((st) => (st.leads.some((l) => l.id === leadId) ? { ...st, count: Math.max(0, st.count - 1), leads: st.leads.filter((l) => l.id !== leadId) } : st)));
    setList((prev) => ({ ...prev, leads: prev.leads.filter((l) => l.id !== leadId), count: Math.max(0, prev.count - 1) }));
    setQueueFor((cur) => (cur && cur.id === leadId ? null : cur));
  }, []);

  // "Assumir": decided by the server in one step; the second person to click is told who has it
  cardLatest.current.claim = (lead) => claim(lead);
  const claim = async (lead) => {
    if (claiming) return;
    setClaiming(true);
    try {
      await api.post(`/leads/${lead.id}/claim`);
      toast.success("Lead assumido: agora ele está na sua carteira");
      setQueueFor(null);
      await load();
      setOpenId(lead.id);
    } catch (err) {
      const e = err && err.response && err.response.data;
      if (e && e.error === "ERR_LEAD_ALREADY_ASSIGNED") {
        toast.info(`${(e.data && e.data.ownerName) || "Outro consultor"} já assumiu este lead.`);
        dropFromScreen(lead.id);
      } else toastError(err);
    } finally { setClaiming(false); }
  };

  // the filters stay in the address (the open lead too), so the page can be shared or reloaded as it is
  useEffect(() => {
    const q = new URLSearchParams(queueFilters(filters));
    if (openId) q.set("lead", String(openId));
    const search = q.toString() ? `?${q}` : "";
    if (search !== location.search) history.replace({ pathname: location.pathname, search });
  }, [filters, openId]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadQueues = useCallback(() => {
    api.get("/me/preferences").then(({ data }) => setMine(Array.isArray(data.savedFilters) ? data.savedFilters : [])).catch(() => {});
    api.get("/crm/views").then(({ data }) => setTeam(Array.isArray(data) ? data : [])).catch(() => {});
  }, []);
  useEffect(() => { loadQueues(); }, [loadQueues]);

  const applyQueue = (q) => {
    const base = {};
    QUEUE_KEYS.forEach((k) => { base[k] = ""; });
    setFilters((cur) => (sameFilters(cur, q.filters) ? base : { ...base, ...q.filters }));
  };
  const saveMine = async (list) => {
    try { const { data } = await api.put("/me/preferences", { savedFilters: list }); setMine(data.savedFilters || []); } catch (err) { toastError(err); }
  };
  const saveTeam = async (list) => {
    try { const { data } = await api.put("/crm/views", { views: list }); setTeam(data || []); } catch (err) { toastError(err); }
  };
  const saveQueue = async (name, shared) => {
    const item = { id: `q${Date.now().toString(36)}`, name, filters: queueFilters(filters) };
    if (shared) await saveTeam([...team, item]); else await saveMine([...mine, item]);
    toast.success(shared ? "Fila compartilhada com a equipe." : "Fila salva.", { autoClose: 2500 });
  };
  // "Atender a fila": the conversation of each lead of the queue, one after the other (the leads on the screen, in their order)
  const workQueue = async (name) => {
    const leads = view === "board" ? (board || []).filter((st) => st.type === "open").flatMap((st) => st.leads) : list.leads;
    const ok = await startRun(history, name, leads.filter((l) => !l.inQueue).slice(0, 100));
    if (!ok) toast.info("Nenhum lead desta fila tem uma conversa para abrir.");
  };

  // A change of a lead that is on the board and stays in the same column updates only its card. Anything else (a new lead, a change of
  // column, a removal) reloads the board, at most once every few seconds: the AI and the automations touch leads all day, and the
  // whole board (two queries per column) used to be read again by every open screen on each of those touches.
  const boardNow = useRef(board);
  useEffect(() => { boardNow.current = board; }, [board]);
  const lastFull = useRef(0);
  useEffect(() => {
    const socket = openSocket();
    const reload = () => {
      clearTimeout(timer.current);
      const wait = Math.max(500, 5000 - (Date.now() - lastFull.current));
      timer.current = setTimeout(() => { lastFull.current = Date.now(); load(); }, wait);
    };
    socket.on("lead", (data) => {
      // (the one who assumed it reloads by themselves: the card is theirs now)
      if (data && data.action === "claimed" && data.leadId) { if (!user || Number(data.ownerId) !== Number(user.id)) dropFromScreen(Number(data.leadId)); return; }
      const lead = data && data.lead;
      const stages = boardNow.current;
      if (view === "board" && stages && lead && data.action === "update") {
        const column = stages.find((st) => st.leads.some((l) => l.id === lead.id));
        if (column && (lead.stageId === undefined || Number(lead.stageId) === Number(column.id))) {
          setBoard((prev) => prev && prev.map((st) => {
            if (st.id !== column.id) return st;
            return { ...st, leads: st.leads.map((card) => {
              if (card.id !== lead.id) return card;
              const merged = { ...card };
              Object.keys(card).forEach((k) => { if (lead[k] !== undefined) merged[k] = lead[k]; });
              return merged;
            }) };
          }));
          return;
        }
      }
      reload();
    });
    return () => { clearTimeout(timer.current); socket.disconnect(); };
  }, [load, view, dropFromScreen, user]);

  const moveLead = async (leadId, stage, e, extra = {}) => { e && e.persist && e.persist();
    // optimistic update so the card lands instantly
    setBoard((prev) => {
      if (!prev) return prev;
      let moved;
      const without = prev.map((s) => {
        const found = s.leads.find((l) => l.id === leadId);
        if (found) { moved = found; return { ...s, count: s.count - 1, leads: s.leads.filter((l) => l.id !== leadId) }; }
        return s;
      });
      return without.map((s) => (s.id === stage.id && moved ? { ...s, count: s.count + 1, leads: [moved, ...s.leads] } : s));
    });
    try {
      const pos = e ? { x: e.clientX, y: e.clientY } : null;
      if ((await putStage(leadId, stage, extra)) && stage.type === "won" && pos) burst(pos.x, pos.y);
    } catch (err) { toastError(err); }
    load();
  };

  const dropOn = (id, stage, e) => {
    if (!id || !board) return;
    const current = board.find((s) => s.leads.some((l) => l.id === id));
    if (current && current.id === stage.id) return;
    if (stage.type === "lost") setLostFor({ id, stage });
    else if (stage.type === "won") {
      // enrollment goes through the confirmation (polo, tutor, fee)
      const lead = board.flatMap((s) => s.leads).find((l) => l.id === id);
      if (lead) setEnrollFor(lead);
    } else moveLead(id, stage, e);
  };

  const onDrop = (e, stage) => {
    e.preventDefault();
    setOver(null);
    const id = Number(e.dataTransfer.getData("text/plain")) || (drag && drag.id);
    setDrag(null);
    dropOn(id, stage, e);
  };

  // While a card is dragged the browser does not scroll the board (nor the column) when the stage of destination is out of sight: the board scrolls by
  // itself when the pointer is near its top or bottom edge, and so does the column under the pointer.
  useEffect(() => {
    if (!drag) return undefined;
    let raf = 0;
    const EDGE = 90;
    const MAX = 22;
    const speedOf = (rect, y) => (y < rect.top + EDGE ? -MAX * Math.min(1, (rect.top + EDGE - y) / EDGE) : y > rect.bottom - EDGE ? MAX * Math.min(1, (y - (rect.bottom - EDGE)) / EDGE) : 0);
    const onMove = (ev) => { pointer.current = { x: ev.clientX, y: ev.clientY }; };
    const tick = () => {
      const { x, y } = pointer.current;
      const under = document.elementFromPoint(x, y);
      const col = under && under.closest ? under.closest("[data-colbody]") : null;
      if (col) { const v = speedOf(col.getBoundingClientRect(), y); if (v) col.scrollTop += v; }
      const board = boardRef.current;
      if (board) { const v = speedOf(board.getBoundingClientRect(), y); if (v) board.scrollTop += v; }
      raf = requestAnimationFrame(tick);
    };
    document.addEventListener("dragover", onMove);
    raf = requestAnimationFrame(tick);
    return () => { document.removeEventListener("dragover", onMove); cancelAnimationFrame(raf); };
  }, [drag]);

  const loadMore = async (stage) => {
    const { data } = await api.get("/leads", { params: { ...params(), stageId: stage.id, offset: stage.leads.length, limit: 30 } });
    setBoard((prev) => prev.map((s) => (s.id === stage.id ? { ...s, leads: [...s.leads, ...data.leads] } : s)));
  };

  const activeFilters = ["ownerId", "courseId", "source", "affiliate", "tagId", "ready", "followUp", "from", "nextStep", "stale", "proposal", "temperature", "formPending", "chance"].filter((k) => filters[k]).length;
  const queues = [...PRESET_QUEUES, ...team.map((q) => ({ ...q, team: true })), ...[...mine].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0))];
  const activeQueue = queues.find((q) => sameFilters(filters, q.filters));
  const hasFilter = Object.keys(queueFilters(filters)).length > 0;
  // the leads of the common queue on the screen (only a consultant gets them as cards)
  const queueCount = view === "board" ? (board || []).reduce((a, s) => a + s.leads.filter((l) => l.inQueue).length, 0) : (list.leads || []).filter((l) => l.inQueue).length;
  const totalOpen = board ? board.filter((s) => s.type === "open").reduce((a, s) => a + s.count, 0) : 0;

  return (
    <MainContainer>
      {enrollFor && <EnrollDialog open lead={enrollFor} onClose={() => setEnrollFor(null)} onDone={() => load()} />}
      <LostDialog open={!!lostFor} reasons={ctx.options.lostReasons} onClose={() => setLostFor(null)}
        onConfirm={(reason, note) => { const f = lostFor; setLostFor(null); moveLead(f.id, f.stage, null, { lostReason: reason, lostNote: note }); }} />
      {/* every stage one click away (keyboard and touch): the same rules as a drop (enrollment asks for the confirmation, lost asks for the reason) */}
      <Menu anchorEl={moveMenu && moveMenu.el} open={!!moveMenu} onClose={() => setMoveMenu(null)} getContentAnchorEl={null}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
        <Typography variant="caption" color="textSecondary" style={{ display: "block", padding: "4px 16px 6px" }}>Mover para</Typography>
        {(board || []).map((stage) => {
          const here = moveMenu && board.some((x) => x.id === stage.id && x.leads.some((l) => l.id === moveMenu.lead.id));
          return (
            <MenuItem key={stage.id} dense disabled={!!here} onClick={(e) => { const lead = moveMenu.lead; setMoveMenu(null); dropOn(lead.id, stage, e); }}>
              <span className={classes.dot} style={{ background: stage.color, marginRight: 10 }} />{stage.name}
            </MenuItem>
          );
        })}
      </Menu>
      <NewLeadDialog open={newOpen} onClose={() => setNewOpen(false)} ctx={ctx} onCreated={(id) => { setOpenId(id); load(); }} />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} onDone={load} />
      <StandaloneProposals open={avulsas} onClose={() => setAvulsas(false)} ctx={ctx} />
      <Dialog open={!!queueFor} onClose={() => setQueueFor(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Lead na fila comum</DialogTitle>
        {queueFor && (
          <DialogContent>
            <Typography variant="subtitle1" style={{ fontWeight: 700 }}>{queueFor.name}</Typography>
            <Typography variant="body2">{queueFor.phone || "Sem telefone"}</Typography>
            {queueFor.course && <Typography variant="body2">Curso: {queueFor.course.name}</Typography>}
            {queueFor.city && <Typography variant="body2">Cidade: {queueFor.city}{queueFor.state ? `/${queueFor.state}` : ""}</Typography>}
            <Typography variant="body2">Origem: {queueFor.source || "—"}</Typography>
            <Typography variant="caption" color="textSecondary" style={{ display: "block", marginTop: 12 }}>
              Ninguém assumiu este lead ainda. O primeiro que assumir passa a atendê-lo e ele sai da fila dos outros. CPF, documentos e anotações aparecem depois de assumir.
            </Typography>
          </DialogContent>
        )}
        <DialogActions>
          <Button variant="outlined" color="secondary" onClick={() => setQueueFor(null)}>Fechar</Button>
          <Button variant="contained" color="primary" disabled={claiming} onClick={() => claim(queueFor)}>{claiming ? "Assumindo..." : "Assumir"}</Button>
        </DialogActions>
      </Dialog>
      <LeadDrawer leadId={openId} ctx={ctx} onClose={() => setOpenId(null)} onChanged={load} />
      <QuickTaskDialog lead={scheduleFor} onClose={() => setScheduleFor(null)} onDone={load} />
      <SaveQueueDialog open={saveOpen} manager={manager} onClose={() => setSaveOpen(false)} onSave={saveQueue} />
      <ManageQueuesDialog open={manageOpen} mine={mine} team={team} manager={manager} onClose={() => setManageOpen(false)} onMine={saveMine} onTeam={saveTeam} />

      <MainHeader>
        <Title>Funil de captação</Title>
        {funnels.length > 1 && (
          <TextField select size="small" variant="outlined" value={pipelineId || (view === "list" ? "" : (defaultPipeline(ctx.pipelines) || {}).id || "")}
            onChange={(e) => { const v = e.target.value; setPipelineId(v); }} SelectProps={{ displayEmpty: true }}
            inputProps={{ "aria-label": "Funil" }} style={{ minWidth: 170 }} className={classes.funnelSelect}>
            {view === "list" && <MenuItem value="">Todos os funis</MenuItem>}
            {funnels.map((f) => <MenuItem key={f.id} value={f.id}>{f.name}</MenuItem>)}
          </TextField>
        )}
        {board && <Chip size="small" label={`${totalOpen} em andamento`} />}
        {queueCount > 0 && <Chip size="small" color="primary" clickable onClick={() => setFilters((f) => ({ ...f, ownerId: f.ownerId === "none" ? "" : "none" }))} label={`${queueCount} na fila comum`} title="Leads novos que ninguém assumiu ainda: clique para filtrar" />}
        <MainHeaderButtonsWrapper>
          {/* on the phone only the icons: the buttons fit one line under the title */}
          <ButtonGroup size="small" style={phone ? { height: 40 } : undefined}>
            <Button onClick={() => setView("board")} variant={view === "board" ? "contained" : "outlined"} color={view === "board" ? "primary" : "default"} startIcon={phone ? undefined : <LayoutGrid size={15} />} aria-label="Ver como funil" aria-pressed={view === "board"}>{phone ? <LayoutGrid size={17} /> : "Funil"}</Button>
            <Button onClick={() => setView("list")} variant={view === "list" ? "contained" : "outlined"} color={view === "list" ? "primary" : "default"} startIcon={phone ? undefined : <List size={15} />} aria-label="Ver como lista" aria-pressed={view === "list"}>{phone ? <List size={17} /> : "Lista"}</Button>
          </ButtonGroup>
          {phone ? (
            <>
              {isManagerUser(user) && <IconButton size="small" aria-label="Automatizar o funil" title="Automatizar" onClick={() => history.push("/crm/automatizar")} style={{ border: "1px solid var(--line-strong)", borderRadius: 10, width: 40, height: 40 }}><Zap size={18} /></IconButton>}
              <IconButton size="small" aria-label="Importar leads" onClick={() => setImportOpen(true)} style={{ border: "1px solid var(--line-strong)", borderRadius: 10, width: 40, height: 40 }}><Upload size={18} /></IconButton>
              <IconButton size="small" aria-label="Proposta avulsa" title="Proposta avulsa" onClick={() => setAvulsas(true)} style={{ border: "1px solid var(--line-strong)", borderRadius: 10, width: 40, height: 40 }}><FilePlus2 size={18} /></IconButton>
              {isManagerUser(user) && <IconButton size="small" aria-label="Leads duplicados" title="Leads duplicados" onClick={() => history.push("/crm/duplicados")} style={{ border: "1px solid var(--line-strong)", borderRadius: 10, width: 40, height: 40 }}><Copy size={18} /></IconButton>}
              <Button variant="contained" color="primary" disableElevation startIcon={<Plus size={16} />} onClick={() => setNewOpen(true)} style={{ minHeight: 40 }}>Novo</Button>
            </>
          ) : (
            <>
              {isManagerUser(user) && <Button variant="outlined" startIcon={<Zap size={16} />} onClick={() => history.push("/crm/automatizar")}>Automatizar</Button>}
              <Button variant="outlined" startIcon={<Upload size={16} />} onClick={() => setImportOpen(true)}>Importar</Button>
              <Button variant="outlined" startIcon={<FilePlus2 size={16} />} onClick={() => setAvulsas(true)}>Proposta avulsa</Button>
              {isManagerUser(user) && <Button variant="outlined" startIcon={<Copy size={16} />} onClick={() => history.push("/crm/duplicados")}>Duplicados</Button>}
              <Button variant="contained" color="primary" startIcon={<Plus size={16} />} onClick={() => setNewOpen(true)}>Novo lead</Button>
            </>
          )}
        </MainHeaderButtonsWrapper>
      </MainHeader>

      {filters.from && (
        <div className={classes.periodRow} role="status">
          <span>Leads que chegaram de {brDay(filters.from)} a {brDay(filters.to || filters.from)}</span>
          <Button size="small" onClick={() => setFilters((f) => ({ ...f, from: "", to: "" }))}>Ver todos</Button>
        </div>
      )}
      {phone ? (
        <>
          <div className={classes.phoneBar}>
            <TextField size="small" variant="outlined" placeholder="Buscar nome, telefone ou e-mail" value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })} style={{ minWidth: phone ? 0 : 260 }} inputProps={{ "aria-label": "Buscar lead" }}
          InputProps={{ startAdornment: (<InputAdornment position="start"><Search size={16} /></InputAdornment>) }} />
            <Button variant="outlined" className={classes.filterBtn} startIcon={<SlidersHorizontal size={16} />} onClick={() => setSheet(true)} aria-haspopup="dialog">
              Filtros{activeFilters ? ` (${activeFilters})` : ""}
            </Button>
          </div>
          <Drawer anchor="bottom" open={sheet} onClose={() => setSheet(false)} PaperProps={{ className: classes.sheet, role: "dialog", "aria-label": "Filtros do funil" }}>
            <div className={classes.sheetHead}>
              <h2>Filtros</h2>
              {activeFilters > 0 && <Button size="small" onClick={() => setFilters((f) => ({ ...f, ownerId: "", courseId: "", source: "", affiliate: "", tagId: "", ready: "", followUp: "", from: "", to: "", nextStep: "", stale: "", proposal: "", temperature: "", formPending: "", chance: "" }))}>Limpar</Button>}
            </div>
            <TextField select size="small" variant="outlined" label="Responsável" value={filters.ownerId} onChange={(e) => setFilters({ ...filters, ownerId: e.target.value })} style={phone ? { width: "100%" } : { minWidth: 160 }}>
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="none">Sem responsável</MenuItem>
          {ctx.users.map((u) => (<MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>))}
        </TextField>
        <CourseSelect courses={ctx.courses} allLabel="Todos" value={filters.courseId} onChange={(id) => setFilters((cur) => ({ ...cur, courseId: id }))} style={phone ? { width: "100%" } : { minWidth: 220 }} />
        <TextField select size="small" variant="outlined" label="Origem" value={filters.source} onChange={(e) => setFilters({ ...filters, source: e.target.value })} style={phone ? { width: "100%" } : { minWidth: 150 }}>
          <MenuItem value="">Todas</MenuItem>
          {(ctx.options.sources || []).map((s) => (<MenuItem key={s} value={s}>{s}</MenuItem>))}
        </TextField>
        <TextField select size="small" variant="outlined" label="Afiliados" value={filters.affiliate} onChange={(e) => setFilters({ ...filters, affiliate: e.target.value })} style={phone ? { width: "100%" } : { minWidth: 150 }}>
          <MenuItem value="">Todos os leads</MenuItem>
          <MenuItem value="any">Só indicados por afiliado</MenuItem>
        </TextField>
        <TextField select size="small" variant="outlined" label="Etiqueta" value={filters.tagId} onChange={(e) => setFilters({ ...filters, tagId: e.target.value })} style={phone ? { width: "100%" } : { minWidth: 150 }}>
          <MenuItem value="">Todas</MenuItem>
          {ctx.tags.map((t) => (<MenuItem key={t.id} value={String(t.id)}>{t.name}</MenuItem>))}
        </TextField>
        <TextField select size="small" variant="outlined" label="Agente de IA" value={filters.ready} onChange={(e) => setFilters({ ...filters, ready: e.target.value })} style={phone ? { width: "100%" } : { minWidth: 190 }}>
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="consultant">Prontos para o consultor</MenuItem>
        </TextField>
        <TextField select size="small" variant="outlined" label="Retorno" value={filters.followUp} onChange={(e) => setFilters({ ...filters, followUp: e.target.value })} style={phone ? { width: "100%" } : { minWidth: 140 }}>
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="overdue">Atrasados</MenuItem>
          <MenuItem value="today">Hoje</MenuItem>
        </TextField>
            <Button variant="contained" color="primary" disableElevation onClick={() => setSheet(false)} style={{ minHeight: 44 }}>Ver resultados</Button>
          </Drawer>
        </>
      ) : (
        <div className={classes.filters}>
          <TextField size="small" variant="outlined" placeholder="Buscar nome, telefone ou e-mail" value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })} style={{ minWidth: 260 }}
          InputProps={{ startAdornment: (<InputAdornment position="start"><Search size={16} /></InputAdornment>) }} />
        <TextField select size="small" variant="outlined" label="Responsável" value={filters.ownerId} onChange={(e) => setFilters({ ...filters, ownerId: e.target.value })} style={{ minWidth: 160 }}>
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="none">Sem responsável</MenuItem>
          {ctx.users.map((u) => (<MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>))}
        </TextField>
        <CourseSelect courses={ctx.courses} allLabel="Todos" value={filters.courseId} onChange={(id) => setFilters((cur) => ({ ...cur, courseId: id }))} style={{ minWidth: 220 }} />
        <TextField select size="small" variant="outlined" label="Origem" value={filters.source} onChange={(e) => setFilters({ ...filters, source: e.target.value })} style={{ minWidth: 150 }}>
          <MenuItem value="">Todas</MenuItem>
          {(ctx.options.sources || []).map((s) => (<MenuItem key={s} value={s}>{s}</MenuItem>))}
        </TextField>
        <TextField select size="small" variant="outlined" label="Afiliados" value={filters.affiliate} onChange={(e) => setFilters({ ...filters, affiliate: e.target.value })} style={{ minWidth: 150 }}>
          <MenuItem value="">Todos os leads</MenuItem>
          <MenuItem value="any">Só indicados por afiliado</MenuItem>
        </TextField>
        <TextField select size="small" variant="outlined" label="Etiqueta" value={filters.tagId} onChange={(e) => setFilters({ ...filters, tagId: e.target.value })} style={{ minWidth: 150 }}>
          <MenuItem value="">Todas</MenuItem>
          {ctx.tags.map((t) => (<MenuItem key={t.id} value={String(t.id)}>{t.name}</MenuItem>))}
        </TextField>
        <TextField select size="small" variant="outlined" label="Agente de IA" value={filters.ready} onChange={(e) => setFilters({ ...filters, ready: e.target.value })} style={{ minWidth: 190 }}>
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="consultant">Prontos para o consultor</MenuItem>
        </TextField>
        <TextField select size="small" variant="outlined" label="Retorno" value={filters.followUp} onChange={(e) => setFilters({ ...filters, followUp: e.target.value })} style={{ minWidth: 140 }}>
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="overdue">Atrasados</MenuItem>
          <MenuItem value="today">Hoje</MenuItem>
        </TextField>
        </div>
      )}

      <div className={classes.queues} role="toolbar" aria-label="Filas salvas">
        <span className={classes.queueLabel}>Filas</span>
        {queues.map((q) => (
          <button key={q.id} type="button" className={classes.queueChip} aria-pressed={!!activeQueue && activeQueue.id === q.id} onClick={() => applyQueue(q)}
            title={q.team ? "Fila da equipe" : undefined}>
            {q.pinned && <Pin size={12} />}{q.name}{q.team ? " · equipe" : ""}
          </button>
        ))}
        {hasFilter && !activeQueue && <Button size="small" variant="outlined" className={classes.queueAction} startIcon={<Save size={14} />} onClick={() => setSaveOpen(true)}>Salvar filtro</Button>}
        {activeQueue && <Button size="small" variant="contained" color="primary" disableElevation className={classes.queueAction} startIcon={<Play size={14} />} onClick={() => workQueue(activeQueue.name)}>Atender a fila</Button>}
        {activeQueue && <Button size="small" className={classes.queueAction} startIcon={<X size={14} />} onClick={() => applyQueue(activeQueue)}>Limpar</Button>}
        {(mine.length > 0 || (manager && team.length > 0)) && <Button size="small" className={classes.queueAction} startIcon={<Settings2 size={14} />} onClick={() => setManageOpen(true)}>Gerenciar</Button>}
      </div>

      {phone && view === "board" && board && (
        <div className={classes.stageChips} role="tablist" aria-label="Etapas do funil">
          {board.map((stage) => (
            <button key={stage.id} type="button" role="tab" className={classes.stageChip} aria-current={current === stage.id}
              onClick={() => { setCurrent(stage.id); const el = document.getElementById(`stage-${stage.id}`); if (el) el.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" }); }}>
              <span className={classes.dot} style={{ background: stage.color }} />{stage.name}<span style={{ color: stage.color }}>{stage.count}</span>
            </button>
          ))}
        </div>
      )}

      {view === "board" ? (
        <div className={classes.board} ref={boardRef}>
          {drag && board && (
            <div className={classes.dropBar}><div className={classes.dropBarIn} role="group" aria-label="Soltar o lead em uma etapa">
              <span className={classes.dropLabel}>Soltar em:</span>
              {board.map((stage) => (
                <span key={stage.id} className={`${classes.dropChip} ${over === `bar-${stage.id}` ? classes.dropChipOver : ""}`}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); if (over !== `bar-${stage.id}`) setOver(`bar-${stage.id}`); }}
                  onDragLeave={() => setOver((o) => (o === `bar-${stage.id}` ? null : o))}
                  onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDrop(e, stage); }}>
                  <span className={classes.dot} style={{ background: stage.color }} />{stage.name}
                </span>
              ))}
            </div></div>
          )}
          {(board || []).map((stage) => (
            <div key={stage.id} id={`stage-${stage.id}`} className={`${classes.col} ${over === stage.id ? classes.colOver : ""}`} style={{ "--stage": stage.color }}
              onDragOver={(e) => { e.preventDefault(); if (over !== stage.id) setOver(stage.id); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
              onDrop={(e) => onDrop(e, stage)}>
              <div className={classes.colHead}>
                <span className={classes.dot} style={{ background: stage.color }} />
                <span className={classes.colName} title={stage.name}>{stage.name}</span>
                {stage.guide ? (
                  <Tooltip title={<span style={{ whiteSpace: "pre-wrap" }}>{stage.guide}</span>}><span role="img" aria-label={`O que fazer em ${stage.name}: ${stage.guide}`} tabIndex={0} style={{ display: "inline-flex", color: "var(--text-2, #64748b)" }}><Info size={15} /></span></Tooltip>
                ) : null}
                <span className={classes.count} style={{ color: stage.color, borderColor: tint(stage.color, 0.5) }}>{stage.count}</span>
              </div>
              <div className={classes.colBody} data-colbody="1">
                {stage.leads.map((l) => (
                  <LeadCard key={l.id} lead={l} stage={stage} card={card} onSchedule={setScheduleFor} onOpen={cardOpen} onClaim={cardClaim} dragging={!!drag && drag.id === l.id} onMenu={cardMenu}
                    onDragStart={setDrag} onDragEnd={cardDragEnd} />
                ))}
                {stage.count === 0 && <div className={classes.empty}>{phone ? "Nenhum lead nesta etapa" : "Arraste um lead para cá"}</div>}
                {stage.count > stage.leads.length && (
                  <button type="button" className={classes.more} onClick={() => loadMore(stage)}>Carregar mais ({stage.count - stage.leads.length})</button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Paper variant="outlined" className={classes.tableWrap}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Lead</TableCell><TableCell>Curso</TableCell><TableCell>Etapa</TableCell><TableCell>Origem</TableCell>
                <TableCell>Responsável</TableCell><TableCell align="center">Pontos</TableCell><TableCell>Último contato</TableCell><TableCell>Retorno</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {list.leads.map((l) => (
                <TableRow key={l.id} hover style={{ cursor: "pointer" }} onClick={() => (l.inQueue ? setQueueFor(l) : setOpenId(l.id))}>
                  <TableCell><b>{l.name}</b><div style={{ fontSize: 12, opacity: 0.7 }}>{l.phone || l.email}</div></TableCell>
                  <TableCell>{l.course ? l.course.name : "—"}</TableCell>
                  <TableCell><StagePill stage={l.stage} /></TableCell>
                  <TableCell><span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><SourceIcon source={l.source} />{l.source}</span></TableCell>
                  <TableCell>{l.owner ? l.owner.name : l.inQueue ? <Button size="small" variant="contained" color="primary" disableElevation style={{ textTransform: "none", fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); claim(l); }}>Assumir</Button> : <i>sem responsável</i>}</TableCell>
                  <TableCell align="center"><ScoreRing value={l.score} size={28} /></TableCell>
                  <TableCell>{ago(l.lastContactAt || l.createdAt)}</TableCell>
                  <TableCell style={{ color: isOverdue(l.nextFollowUpAt) ? "#dc2626" : undefined, maxWidth: 240 }}>
                    {l.nextFollowUpAt ? format(parseISO(l.nextFollowUpAt), "dd/MM HH:mm") : "—"}
                    {l.nextTask && l.nextTask.title && (
                      <div title={nextTaskText(l.nextTask)} style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: l.nextTask.priority === "high" ? "#dc2626" : "var(--text-2, #64748b)" }}>{nextTaskText(l.nextTask)}</div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {list.leads.length === 0 && (<TableRow><TableCell colSpan={8}><Typography align="center" color="textSecondary" style={{ padding: 24 }}>Nenhum lead encontrado.</Typography></TableCell></TableRow>)}
            </TableBody>
          </Table>
        </Paper>
      )}
    </MainContainer>
  );
};

export default Board;
