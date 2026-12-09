import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import clsx from "clsx";

import { makeStyles } from "@material-ui/core/styles";
import ListItem from "@material-ui/core/ListItem";
import ListItemIcon from "@material-ui/core/ListItemIcon";
import ListItemText from "@material-ui/core/ListItemText";
import ListSubheader from "@material-ui/core/ListSubheader";
import Divider from "@material-ui/core/Divider";
import MessagesSquareIcon from "lucide-react/dist/esm/icons/messages-square";
import AtSignIcon from "lucide-react/dist/esm/icons/at-sign";
// one icon per entry, never repeated (src/layout/menuIcons.test.js checks it)
import PlugIcon from "lucide-react/dist/esm/icons/plug-2";
import ContactIcon from "lucide-react/dist/esm/icons/contact";
import ZapIcon from "lucide-react/dist/esm/icons/zap";
import FileTextIcon from "lucide-react/dist/esm/icons/file-text";
import CalendarClockIcon from "lucide-react/dist/esm/icons/calendar-clock";
import MegaphoneIcon from "lucide-react/dist/esm/icons/megaphone";
import BarChartIcon from "lucide-react/dist/esm/icons/bar-chart-3";
import GaugeIcon from "lucide-react/dist/esm/icons/gauge";
import LineChartIcon from "lucide-react/dist/esm/icons/line-chart";
import KanbanSquareIcon from "lucide-react/dist/esm/icons/kanban-square";
import LayoutDashboardIcon from "lucide-react/dist/esm/icons/layout-dashboard";
import { canOperateRetention, canSeeConnections, isManager, isOwnQrNumber } from "../utils/access";
import { useMyTasks } from "../components/TaskAlert";
import ListTodoIcon from "lucide-react/dist/esm/icons/list-todo";
import MonitorCheckIcon from "lucide-react/dist/esm/icons/monitor-check";
import UsersRoundIcon from "lucide-react/dist/esm/icons/users";
import HeartPulseIcon from "lucide-react/dist/esm/icons/heart-pulse";
import Share2Icon from "lucide-react/dist/esm/icons/share-2";
import WalletIcon from "lucide-react/dist/esm/icons/wallet";
import GoalIcon from "lucide-react/dist/esm/icons/goal";
import SlidersIcon from "lucide-react/dist/esm/icons/sliders-horizontal";
import StoreIcon from "lucide-react/dist/esm/icons/store";
import BriefcaseIcon from "lucide-react/dist/esm/icons/briefcase";
import GraduationCapIcon from "lucide-react/dist/esm/icons/graduation-cap";
import CoursesIcon from "lucide-react/dist/esm/icons/book-open";
import FileSearchIcon from "lucide-react/dist/esm/icons/file-search";
import LibraryIcon from "lucide-react/dist/esm/icons/library";
import BookOpenCheckIcon from "lucide-react/dist/esm/icons/book-open-check";
import BotIcon from "lucide-react/dist/esm/icons/bot";
import WorkflowIcon from "lucide-react/dist/esm/icons/workflow";
import RocketIcon from "lucide-react/dist/esm/icons/rocket";
import BanknoteIcon from "lucide-react/dist/esm/icons/banknote";
import ImageIcon from "lucide-react/dist/esm/icons/image";

import api from "../services/api";
import openSocket from "../services/socket-io";
import useBilletsArea from "../hooks/useBilletsArea";
import { i18n } from "../translate/i18n";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import { AuthContext } from "../context/Auth/AuthContext";
import { screenInPlan } from "../utils/planModules";
import { useCompany } from "../context/Company/CompanyContext";
import ActivityIcon from "lucide-react/dist/esm/icons/activity";
import useUiV2 from "../hooks/useUiV2";
import useResellerOwner from "../hooks/useResellerOwner";
import MenuV2 from "./MenuV2";

const useStyles = makeStyles((theme) => ({
  navItem: {
    position: "relative",
    gap: theme.spacing(1.25),
    margin: theme.spacing(0.125, 0),
    padding: theme.spacing(0.875, 1.25),
    borderRadius: theme.borderRadius.small,
    // on the navy side menu (layout/index.js): light text, the hover and the current page as before, in white tones
    color: "rgba(255,255,255,.78)",
    transition: "background-color .15s, color .15s",
    "&:hover": {
      backgroundColor: "rgba(255,255,255,.08)",
      color: "#fff",
    },
  },
  // the same height folded and open: opening the menu never moves the icons up or down
  navItemCollapsed: {
    position: "relative",
    justifyContent: "center",
    padding: theme.spacing(0.875, 1),
  },
  // the current page: a lighter band and the light blue of the logo (#4595D8) on the icon
  navItemActive: {
    color: "#fff",
    backgroundColor: "rgba(255,255,255,.14)",
    "&:hover": { backgroundColor: "rgba(255,255,255,.14)" },
    "& $navIcon": {
      color: "#4595D8",
    },
    "& $navText": {
      fontWeight: 500,
    },
  },
  navIcon: {
    minWidth: 0,
    color: "inherit",
    // the dock grows the drawing itself (width and height of the vector), never a transform of a picture: the icon stays sharp at any
    // size. The box keeps its size and the drawing is centred over it, so nothing around it moves
    position: "relative",
    width: 22,
    height: 22,
    "& svg": {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: "calc(1.25rem * var(--dock, 1)) !important",
      height: "calc(1.25rem * var(--dock, 1)) !important",
      fontSize: 20,
      transform: "translate(-50%, -50%)",
      transition: "width .14s cubic-bezier(.2,.8,.2,1), height .14s cubic-bezier(.2,.8,.2,1)",
    },
    "@media (prefers-reduced-motion: reduce)": { "& svg": { transition: "none" } },
  },
  navTextRoot: {
    flex: "0 1 auto",
  },
  navText: { fontSize: 14 },
  connectionDot: {
    width: 8,
    height: 8,
    flexShrink: 0,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.palette.error.main,
    boxShadow: `0 0 0 3px ${theme.palette.error.main}33`,
  },
  countBadge: {
    minWidth: 18,
    height: 18,
    padding: "0 5px",
    borderRadius: 9,
    fontSize: 11,
    fontWeight: 700,
    lineHeight: "18px",
    textAlign: "center",
    color: "#111",
    backgroundColor: "#FEF84C",
    flexShrink: 0,
  },
  connectionDotCollapsed: {},
  // with the menu closed the number (or the dot) sits on the corner of the icon: the icons stay in one column, in order
  collapsedAdornment: {
    position: "absolute",
    top: 2,
    right: 2,
    transform: "scale(.82)",
    transformOrigin: "top right",
    pointerEvents: "none",
    display: "flex",
  },
  divider: {
    margin: theme.spacing(1.25, 0.5),
  },
  sectionLabel: {
    ...theme.typography.sectionLabel,
    padding: theme.spacing(0.5, 1.25, 0.75),
    lineHeight: 1.4,
    color: "rgba(255,255,255,.55)",
  },
}));

function ListItemLink(props) {
  const { icon, primary, to, collapsed, adornment, alsoActive } = props;
  const classes = useStyles();
  const { company } = useCompany();

  // The link component must stay the SAME between renders: a new one (the inline alsoActive arrays are new on every render) unmounts the
  // <a> the person just clicked, the focus falls to the page and the menu jumps. So it depends on the text of the list, not on the array.
  const alsoKey = (alsoActive || []).join("|");
  const renderLink = React.useMemo(
    () => {
      const also = alsoKey ? alsoKey.split("|") : null;
      return React.forwardRef((itemProps, ref) => (
        <NavLink
          to={to}
          // "/" and "/crm" are the start of other addresses ("/crm/painel"...): only the exact address lights them
          exact={to === "/" || to === "/crm"}
          // a group stays lit while one of its pages is open (Configurações over Conexões, Usuários...)
          isActive={also ? (match, location) => !!match || also.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`)) : undefined}
          activeClassName={classes.navItemActive}
          ref={ref}
          {...itemProps}
        />
      ));
    },
    [to, classes.navItemActive, alsoKey]
  );

  // a screen of a module that is not in the plan of this installation (resale) is not offered
  if (!screenInPlan(company, to)) return null;

  return (
    <li>
      <ListItem
        button
        component={renderLink}
        className={clsx(classes.navItem, collapsed && classes.navItemCollapsed)}
        data-dock={primary}
        aria-label={collapsed ? primary : undefined}
      >
        {icon ? (
          <ListItemIcon className={classes.navIcon} data-dock-icon="">{icon}</ListItemIcon>
        ) : null}
        {!collapsed && (
          <ListItemText
            primary={primary}
            primaryTypographyProps={{ variant: "body2", noWrap: true, className: classes.navText }}
            classes={{ root: classes.navTextRoot, primary: classes.navText }}
          />
        )}
        {adornment ? collapsed ? <span className={classes.collapsedAdornment}>{adornment}</span> : adornment : null}
      </ListItem>
    </li>
  );
}

// The folded menu as a dock: the icons grow the closer the pointer is (the nearest one the most, its neighbours less) and the name of
// the nearest item shows beside it. Only the icon is transformed, so no size changes and nothing shakes. Off on touch screens and for
// who asked for less motion. Written by hand after the Dock of 21st.dev (the original needs framer-motion and React 18).
const DOCK_REACH = 96;
const DOCK_GROW = 0.45;
const useDock = (on) => {
  const box = useRef(null);
  const label = useRef(null);
  const frame = useRef(0);
  const fine = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const active = on && fine;
  const leave = useCallback(() => {
    cancelAnimationFrame(frame.current);
    if (box.current) box.current.querySelectorAll("[data-dock-icon]").forEach((el) => { el.style.removeProperty("--dock"); });
    if (label.current) label.current.style.opacity = "0";
  }, []);
  const move = useCallback((e) => {
    if (!active || !box.current) return;
    const y = e.clientY;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (!box.current) return;
      let near = null;
      let best = Infinity;
      box.current.querySelectorAll("[data-dock]").forEach((el) => {
        const r = el.getBoundingClientRect();
        const d = Math.abs(y - (r.top + r.height / 2));
        const k = Math.max(0, 1 - d / DOCK_REACH);
        const icon = el.querySelector("[data-dock-icon]");
        if (icon) icon.style.setProperty("--dock", (1 + DOCK_GROW * k * k * (3 - 2 * k)).toFixed(3));
        if (d < best) { best = d; near = el; }
      });
      const tag = label.current;
      if (!tag) return;
      if (near && best < 24) {
        const r = near.getBoundingClientRect();
        tag.textContent = near.getAttribute("data-dock") || "";
        tag.style.top = `${Math.round(r.top + r.height / 2)}px`;
        tag.style.left = `${Math.round(r.right + 14)}px`;
        tag.style.opacity = "1";
      } else tag.style.opacity = "0";
    });
  }, [active]);
  // the menu opened (or the screen changed): the icons go back to their size
  useEffect(() => { if (!active) leave(); return leave; }, [active, leave]);
  return { box, label, move: active ? move : undefined, leave: active ? leave : undefined };
};

const MainListItems = (props) => {
  const { drawerClose, collapsed } = props;
  const dock = useDock(collapsed);
  const classes = useStyles();
  // the new menu (ESP-025, T01): behind the key ui_v2_menu, off by default; off, nothing below changes
  const uiV2Menu = useUiV2("menu");
  const uiV2Welcome = useUiV2("boasvindas");
  // the new dashboard (T03, /painel): behind the key ui_v2_dashboard; off, no item and no route change
  const uiV2Dashboard = useUiV2("dashboard");
  const { company } = useCompany();
  const { whatsApps } = useContext(WhatsAppsContext);
  const { user } = useContext(AuthContext);
  const [connectionWarning, setConnectionWarning] = useState(false);
  const [aiReview, setAiReview] = useState(0);
  const [followUps, setFollowUps] = useState(0);
  const myTasks = useMyTasks();

  // curricular analyses whose 24-hour return is waiting for an answer (mine; the management sees all)
  useEffect(() => {
    if (!user || !user.id) return undefined;
    const load = () => api.get("/analysis/follow-ups").then(({ data }) => setFollowUps(Number(data.total) || 0)).catch(() => {});
    load();
    const timer = setInterval(() => { if (document.visibilityState === "visible") load(); }, 5 * 60 * 1000);
    window.addEventListener("followups:changed", load);
    const socket = openSocket();
    // the live notice refreshes this counter and any open list (they listen to the same event)
    const live = () => { try { window.dispatchEvent(new Event("followups:changed")); } catch (e) { /* old browser */ } };
    socket.on("followUp", live);
    return () => { clearInterval(timer); window.removeEventListener("followups:changed", load); socket.off("followUp", live); socket.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user && user.id]);

  // "Comece aqui": the first steps of the managers, at the top of the menu until they are all done or the person takes it out
  const [gettingStarted, setGettingStarted] = useState(null);
  useEffect(() => {
    if (!user || !user.id || !isManager(user)) return undefined;
    const load = () => Promise.all([api.get("/system/getting-started"), api.get("/me/preferences")])
      .then(([{ data }, { data: prefs }]) => setGettingStarted({ missing: Number(data.missing) || 0, finished: data.done >= data.total, hidden: !!(prefs && prefs.gettingStartedHidden) }))
      .catch(() => {});
    load();
    window.addEventListener("getting-started:changed", load);
    return () => window.removeEventListener("getting-started:changed", load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user && user.id]);

  // Boletos (ESP-021): on as soon as the area is on (by the plan of the installation or saved) for who reads it; checked again live
  const billetsArea = useBilletsArea(user);
  // T16: a área da revenda, só para o dono (e com a chave ligada)
  const resellerAccess = useResellerOwner();
  const reseller = resellerAccess.v2 && resellerAccess.owner === true;

  // answers the team gave that the owner has not reviewed yet
  useEffect(() => {
    if (!isManager(user)) return undefined;
    const load = () => api.get("/ai-learnings/pending").then(({ data }) => setAiReview(data.count)).catch(() => {});
    load();
    const socket = openSocket();
    socket.on("aiLearning", load);
    return () => socket.disconnect();
  }, [user]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (whatsApps.length > 0) {
        const offlineWhats = whatsApps.filter((whats) => {
          // only the numbers this person can reconnect (all for the management, their own for the others)
          if (!isManager(user) && !isOwnQrNumber(user, whats)) return false;
          return (
            whats.status === "qrcode" ||
            whats.status === "PAIRING" ||
            whats.status === "DISCONNECTED" ||
            whats.status === "TIMEOUT" ||
            whats.status === "OPENING"
          );
        });
        if (offlineWhats.length > 0) {
          setConnectionWarning(true);
        } else {
          setConnectionWarning(false);
        }
      }
    }, 2000);
    return () => clearTimeout(delayDebounceFn);
  }, [whatsApps, user && user.id]);

  // the same entry for everybody (the managers find it in the group of the automations)
  const connectionsLink = (
    <ListItemLink
      to="/connections"
      primary={i18n.t("mainDrawer.listItems.connections")}
      icon={<PlugIcon className="ico" />}
      collapsed={collapsed}
      adornment={connectionWarning && <span className={clsx(classes.connectionDot, collapsed && classes.connectionDotCollapsed)} title="Há conexão com problema" />}
    />
  );

  // my late tasks (red) or, when none is late, the ones for today: visible without opening anything
  const tasksBadge = (myTasks.overdue + myTasks.today > 0) && (
    <span className={classes.countBadge} style={myTasks.overdue > 0 ? { background: "#dc2626", color: "#fff" } : undefined} title={`${myTasks.overdue} atrasada(s) · ${myTasks.today} para hoje`}>{myTasks.overdue > 0 ? myTasks.overdue : myTasks.today}</span>
  );

  if (uiV2Menu) {
    const ctx = { user, whatsApps, company, gettingStarted, welcomeGuide: uiV2Welcome, billetsArea, reseller, tasks: myTasks, followUps, aiReview, connectionWarning, dashboard: uiV2Dashboard, t: (k) => i18n.t(k) };
    return (
      <div onClick={drawerClose} ref={dock.box} onMouseMove={dock.move} onMouseLeave={dock.leave}>
        <span ref={dock.label} className="dock-label" aria-hidden="true" />
        <MenuV2 ctx={ctx} Link={ListItemLink} legacyClasses={classes} collapsed={collapsed} />
      </div>
    );
  }

  return (
    <div onClick={drawerClose} ref={dock.box} onMouseMove={dock.move} onMouseLeave={dock.leave}>
      <span ref={dock.label} className="dock-label" aria-hidden="true" />
      {gettingStarted && !gettingStarted.hidden && !gettingStarted.finished && (
        <ListItemLink
          to="/comece-aqui"
          primary="Comece aqui"
          icon={<RocketIcon className="ico" />}
          collapsed={collapsed}
          adornment={gettingStarted.missing > 0 && <span className={classes.countBadge} title="Passos obrigatórios que faltam">{gettingStarted.missing}</span>}
        />
      )}
      {/* the conversations come first: they are the home of the system */}
      <ListItemLink
        to="/tickets"
        primary="Conversas"
        icon={<MessagesSquareIcon className="ico" />}
        collapsed={collapsed}
      />
      {/* the comments of the Instagram posts (answer in public or in private), for whoever works with an Instagram connection */}
      {user.role !== "relacionamento" && (whatsApps || []).some((w) => w.channel === "instagram") && (
        <ListItemLink to="/instagram/comentarios" primary="Comentários" icon={<AtSignIcon className="ico" />} collapsed={collapsed} />
      )}
      {/* the team works from the conversations and the CRM; the full list of contacts is for the management */}
      {isManager(user) && (
        <ListItemLink
          to="/contacts"
          primary={i18n.t("mainDrawer.listItems.contacts")}
          icon={<ContactIcon className="ico" />}
          collapsed={collapsed}
        />
      )}
      {/* administration and coordination find these two in Configurações; everyone else keeps them here (Conexões only for the
          person who has a QR Code number of their own to keep connected) */}
      {!isManager(user) && (
        <>
          {canSeeConnections(user, whatsApps) && connectionsLink}
          <ListItemLink
            to="/quickAnswers"
            primary={i18n.t("mainDrawer.listItems.quickAnswers")}
            icon={<ZapIcon className="ico" />}
            collapsed={collapsed}
          />
        </>
      )}
      {!collapsed && (
        <ListSubheader disableSticky className={classes.sectionLabel}>CRM</ListSubheader>
      )}
      {/* the funnel and its panel: the sales pipeline (a tutor sees their own leads too); not for the relationship team */}
      {user.role !== "relacionamento" && (
        <>
          <ListItemLink to="/crm" primary="Funil de captação" icon={<KanbanSquareIcon className="ico" />} collapsed={collapsed} />
          <ListItemLink to="/crm/painel" primary="Painel do CRM" icon={<LayoutDashboardIcon className="ico" />} collapsed={collapsed} adornment={myTasks.triage > 0 && <span className={classes.countBadge} style={myTasks.triageLate > 0 ? { background: "#dc2626", color: "#fff" } : undefined} title="Leads novos para conferir até o fim do dia">{myTasks.triage}</span>} />
        </>
      )}
      {/* the installation Ingressa Vendas (INSTALL_KIND=ingressa_vendas): the keepers of polos and the agent that contacts them */}
      {isManager(user) && company && company.prospeccao && <ListItemLink to="/prospeccao" primary="Prospecção" icon={<BriefcaseIcon className="ico" />} collapsed={collapsed} />}
      {<ListItemLink to="/crm/tarefas" primary="Tarefas" icon={<ListTodoIcon className="ico" />} collapsed={collapsed} adornment={tasksBadge} />}
      {/* proposals of a scholarship for someone who is not a lead of yours (a colleague's lead, a simulation) */}
      {["admin", "coordenacao", "consultor"].includes(user.profile === "admin" ? "admin" : user.role || "consultor") && (
        <ListItemLink to="/crm/propostas" primary="Propostas" icon={<FileTextIcon className="ico" />} collapsed={collapsed} />
      )}
      {["admin", "coordenacao", "consultor"].includes(user.profile === "admin" ? "admin" : user.role || "consultor") && (
        <ListItemLink to="/crm/comissoes" primary="Comissões" icon={<WalletIcon className="ico" />} collapsed={collapsed} />
      )}
      {/* the goals of every polo and every consultant: the whole team follows them; only the management edits */}
      {<ListItemLink to="/crm/metas-polos" alsoActive={["/crm/metas", "/crm/matriculas"]} primary="Metas" icon={<GoalIcon className="ico" />} collapsed={collapsed} />}
      {!collapsed && (
        <ListSubheader disableSticky className={classes.sectionLabel}>Cursos e alunos</ListSubheader>
      )}
      <ListItemLink to="/grades" primary="Grades" icon={<LibraryIcon className="ico" />} collapsed={collapsed} />
      <ListItemLink to="/cursos" primary="Cursos e materiais" icon={<CoursesIcon className="ico" />} collapsed={collapsed} />
      <ListItemLink
        to="/analise-curricular"
        primary="Análise curricular"
        icon={<FileSearchIcon className="ico" />}
        collapsed={collapsed}
        adornment={followUps > 0 && <span className={classes.countBadge} title="Retornos de 24 horas para registrar">{followUps}</span>}
      />
      {/* the tutoring department in one place: the students, their ambientação, retention, academic analyses and the portal */}
      {!collapsed && (
        <ListSubheader disableSticky className={classes.sectionLabel}>Tutoria</ListSubheader>
      )}
      {/* the ambientação is a tab of "Alunos da tutoria" for whoever works the tutoring; the others keep the board on its own */}
      {(isManager(user) || ["tutor", "academico"].includes(user.role)) ? (
        <ListItemLink to="/meus-alunos" alsoActive={["/ambientacao"]} primary={isManager(user) ? "Alunos da tutoria" : "Meus alunos"} icon={<UsersRoundIcon className="ico" />} collapsed={collapsed} adornment={myTasks.onboarding > 0 && <span className={classes.countBadge} title="Alunos esperando a ambientação">{myTasks.onboarding}</span>} />
      ) : (
        <ListItemLink to="/ambientacao" primary="Ambientação" icon={<MonitorCheckIcon className="ico" />} collapsed={collapsed} adornment={myTasks.onboarding > 0 && <span className={classes.countBadge} title="Alunos esperando a ambientação">{myTasks.onboarding}</span>} />
      )}
      {canOperateRetention(user) && (
        <ListItemLink to="/crm/retencao" primary="Retenção" icon={<HeartPulseIcon className="ico" />} collapsed={collapsed} />
      )}
      {billetsArea && (
        <ListItemLink to="/boletos" primary="Boletos" icon={<BanknoteIcon className="ico" />} collapsed={collapsed} />
      )}
      {(isManager(user) || ["tutor", "academico"].includes(user.role)) && (
        <>
          <ListItemLink to="/analise-academica" primary="Análise acadêmica" icon={<BookOpenCheckIcon className="ico" />} collapsed={collapsed} />
          <ListItemLink to="/alunos" primary="Alunos do portal" icon={<GraduationCapIcon className="ico" />} collapsed={collapsed} />
        </>
      )}
      {["admin", "coordenacao", "consultor"].includes(user.profile === "admin" ? "admin" : user.role || "consultor") && (
        <ListItemLink to="/afiliados" primary="Afiliados" icon={<Share2Icon className="ico" />} collapsed={collapsed} />
      )}
      {/* the tools that make the company advance are one click away, not inside Configurações */}
      {isManager(user) && (
        <>
          {!collapsed && <ListSubheader disableSticky className={classes.sectionLabel}>Automação e IA</ListSubheader>}
          <ListItemLink
            to="/ai-agents"
            primary="Agentes de IA"
            icon={<BotIcon className="ico" />}
            collapsed={collapsed}
            adornment={aiReview > 0 && <span className={classes.countBadge} title="Respostas da equipe para você revisar">{aiReview}</span>}
          />
          <ListItemLink to="/chatbot" primary="Chatbot e fluxos" icon={<WorkflowIcon className="ico" />} collapsed={collapsed} />
          {connectionsLink}
        </>
      )}
      <Divider className={classes.divider} />
      <ListItemLink
        to="/schedules"
        primary="Agendamentos"
        icon={<CalendarClockIcon className="ico" />}
        collapsed={collapsed}
      />
      {["admin", "coordenacao", "consultor", "tutor", "academico"].includes(user.profile === "admin" ? "admin" : user.role || "consultor") && (
        <ListItemLink
          to="/campaigns"
          primary="Campanhas"
          icon={<MegaphoneIcon className="ico" />}
          collapsed={collapsed}
        />
      )}
      {/* the posts of the social networks (the marketing of the management): the calendar of what goes out on Instagram */}
      {isManager(user) && (
        <ListItemLink to="/publicacoes" primary="Publicações" icon={<ImageIcon className="ico" />} collapsed={collapsed} />
      )}
      {/* two separate places: the management sees the whole team (Estatísticas); a consultant sees only their own (Meu desempenho);
          the tutor keeps the numbers of the tutoring */}
      {uiV2Dashboard && (
        <ListItemLink to="/painel" primary="Painel" icon={<ActivityIcon className="ico" />} collapsed={collapsed} />
      )}
      {isManager(user) && (
        <ListItemLink
          to="/estatisticas"
          alsoActive={["/reports", "/estatisticas/tutoria", "/estatisticas/captacao", "/estatisticas/site"]}
          primary="Estatísticas"
          icon={<BarChartIcon className="ico" />}
          collapsed={collapsed}
        />
      )}
      {["tutor", "academico"].includes(user.role) && !isManager(user) ? (
        <ListItemLink to="/estatisticas/tutoria" primary="Minha tutoria" icon={<LineChartIcon className="ico" />} collapsed={collapsed} />
      ) : (
        // everyone of the commercial side has their own results one click away: the consultant, and also who manages and attends
        <ListItemLink to="/meu-desempenho" alsoActive={isManager(user) ? [] : ["/estatisticas", "/reports", "/estatisticas/captacao"]} primary="Meu desempenho" icon={<GaugeIcon className="ico" />} collapsed={collapsed} />
      )}
      {isManager(user) && (
        <>
          <Divider className={classes.divider} />
          <ListItemLink
            to="/configuracoes"
            alsoActive={["/quickAnswers", "/settings"]}
            primary="Configurações"
            icon={<SlidersIcon className="ico" />}
            collapsed={collapsed}
            adornment={
              (connectionWarning || aiReview > 0) && (
                connectionWarning
                  ? <span className={clsx(classes.connectionDot, collapsed && classes.connectionDotCollapsed)} title="Há conexão desconectada" />
                  : <span className={classes.countBadge} title="Respostas da equipe para você revisar">{aiReview}</span>
              )
            }
          />
          {reseller && <ListItemLink to="/revenda" primary="Revenda" icon={<StoreIcon className="ico" />} collapsed={collapsed} />}
        </>
      )}
    </div>
  );
};

export default MainListItems;
