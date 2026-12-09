import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useHistory, useLocation } from "react-router-dom";
import { Button, InputAdornment, TextField, makeStyles, useMediaQuery } from "@material-ui/core";
import { Search } from "lucide-react";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager, isStrictAdmin } from "../../utils/access";
import api from "../../services/api";
import useUiV2 from "../../hooks/useUiV2";
import useResellerOwner from "../../hooks/useResellerOwner";
import FrameV2, { useResaleOwner } from "./FrameV2";
import Home from "./Home";
import GroupPage from "./GroupPage";
import MyProfile from "./MyProfile";
import { searchGroups, visibleGroups, wantedGroup } from "./groups";
import { useCrm, useSettings } from "./sections";

// Configurações: where the rules of the system are set. Each group holds the real controls (saved as soon as they change).
// The lists that are not in the side menu (people, polos, queues, the CRM lists...) open here beside the menu, never a second way to what
// the menu already has. The groups, their sections and who sees each one: groups.js. The page of each group: GroupPage.js.
// With ui_v2_config (on by default) /configuracoes opens on the start page (Home: search, one card per section with how it is doing,
// and the pending items); a group opens in the new frame (FrameV2). With the key off, the frame of always, below.
const useStyles = makeStyles((theme) => ({
  // on a computer the list of groups and the open group scroll each on their own (the list never runs away with the page); on a phone one scroll
  body: { flex: 1, minHeight: 0, overflow: "hidden", display: "flex", [theme.breakpoints.down("sm")]: { display: "block", overflowY: "auto", overflowX: "hidden", ...theme.scrollbarStyles, paddingBottom: theme.spacing(4) }, [theme.breakpoints.down("xs")]: { padding: "0 12px 32px" } },
  layout: { flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "260px minmax(0,1fr)", gridTemplateRows: "minmax(0, 1fr)", gap: theme.spacing(3), [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr", gridTemplateRows: "auto" } },
  scrollArea: { minHeight: 0, overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain", ...theme.scrollbarStyles, paddingBottom: theme.spacing(4), [theme.breakpoints.down("sm")]: { overflow: "visible", paddingBottom: 0 } },
  // the phone shows the list of groups first and the group in full after a tap (with "Voltar"), like the settings of a phone
  rail: { display: "flex", flexDirection: "column", gap: 2, paddingRight: 4 },
  railBtn: {
    border: 0, background: "transparent", color: theme.palette.text.secondary, textAlign: "left", cursor: "pointer", fontFamily: "inherit", padding: "9px 12px", borderRadius: 12,
    display: "flex", gap: 11, alignItems: "center", "& > svg": { flex: "none" }, "&:hover": { background: theme.palette.action.hover, color: theme.palette.text.primary },
    [theme.breakpoints.down("sm")]: { padding: "12px", borderBottom: theme.border.divider, borderRadius: 0 },
  },
  railOn: { background: theme.palette.action.selected, color: theme.palette.text.primary },
  railLabel: { fontSize: 14, fontWeight: 600, lineHeight: 1.2 },
  railSection: { fontSize: 11, fontWeight: 700, letterSpacing: ".07em", textTransform: "uppercase", color: theme.palette.text.secondary, opacity: 0.8, padding: "14px 12px 4px", "&:first-child": { paddingTop: 2 } },
  pending: { marginLeft: "auto", minWidth: 20, height: 20, padding: "0 6px", borderRadius: 10, background: "var(--c-lost)", color: "var(--surface)", fontSize: 11.5, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" },
  back: { display: "none !important", [theme.breakpoints.down("sm")]: { display: "inline-flex !important" } },
  railHint: { fontSize: 11.5, opacity: 0.75 },
  panel: { display: "grid", gap: theme.spacing(2), maxWidth: 820 },
  // a list that used to be its own page (people, polos, CRM lists): the whole width, its own title and buttons
  panelWide: { maxWidth: "none", minWidth: 0 },
  embed: { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 480 },
  head: { marginBottom: theme.spacing(0.5) },
  h: { fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" },
  sub: { fontSize: 13.5, color: theme.palette.text.secondary, marginTop: 2 },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
}));

// the readiness of the system (Prontidão): the count of required items still missing (a badge on the group, seen from anywhere in
// Configurações) and, on the start page, the pending items and how each section is doing. It follows what is saved.
const useReadiness = (deps) => {
  const [state, setState] = useState({ items: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api.get("/system/readiness")
        .then(({ data }) => { if (alive) setState({ items: Array.isArray(data && data.items) ? data.items : [], failed: false }); })
        .catch(() => { if (alive) setState((cur) => ({ items: cur.items, failed: true })); });
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [...deps, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  const retry = useCallback(() => { setState((cur) => ({ items: cur.items, failed: false })); setAttempt((n) => n + 1); }, []);
  return { ...state, loading: state.items === null && !state.failed, retry };
};

const SettingsHub = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const history = useHistory();
  const { search } = useLocation();
  const admin = isManager(user); // administrator or coordination: the settings of the team and the CRM
  // the credentials (payment gateway, e-mail account, API tokens) are the administrator's alone
  const system = isStrictAdmin(user);
  const uiV2 = useUiV2("config");
  // T16: com a área própria da revenda ligada (e sendo o dono), o grupo sai daqui para não haver dois caminhos
  const reseller = useResellerOwner();
  const resellerMoved = reseller.v2 && reseller.owner === true;
  // the shortcut "Revenda" of the new frame and of the start page: only for the owner of the resale
  const resaleOwner = useResaleOwner(system && uiV2);
  const groups = useMemo(() => visibleGroups({ admin, system, uiV2, resellerMoved }), [admin, system, uiV2, resellerMoved]);
  const asked = new URLSearchParams(search).get("secao");
  const wanted = wantedGroup(asked);
  // the new frame starts on the start page (null); the frame of always on Prontidão
  const fallback = uiV2 ? null : "prontidao";
  const allowedId = (id) => (id && groups.some((g) => g.id === id) ? id : fallback);
  const [group, setGroup] = useState(() => allowedId(wanted));
  // the phone (frame of always): the list first; a group opens in full (and "Voltar" brings the list back)
  const narrow = useMediaQuery((theme) => theme.breakpoints.down("sm"), { noSsr: true });
  const [listOnPhone, setListOnPhone] = useState(!wanted);
  const [q, setQ] = useState("");
  const [values, save, valuesFailed, retryValues] = useSettings();
  const readiness = useReadiness([group, values]);
  const pendingCount = (readiness.items || []).filter((i) => !i.ok && i.level === "required").length;
  const crm = useCrm(true);

  // a group this profile cannot open (an old link, a bookmark of someone else) falls back to the start (or to the first group), never the
  // last one seen; an old name of a group (?secao=captacao) moves the address to the name of today
  useEffect(() => {
    setGroup(allowedId(wanted));
    if (asked && wanted !== asked && groups.some((g) => g.id === wanted)) {
      const rest = new URLSearchParams(search);
      rest.set("secao", wanted);
      history.replace(`/configuracoes?${rest.toString()}`);
    }
  }, [wanted, groups]); // eslint-disable-line react-hooks/exhaustive-deps
  const panelRef = React.useRef(null);
  const open = (id) => {
    setGroup(id); setListOnPhone(false); setQ(""); history.replace(`/configuracoes?secao=${id}`);
    if (panelRef.current) panelRef.current.scrollTop = 0;
  };
  const goHome = () => { setGroup(null); setQ(""); history.replace("/configuracoes"); };

  const found = searchGroups(groups, q);
  const current = groups.find((g) => g.id === group) || null;

  if (uiV2) {
    if (!current) {
      return (
        <MainContainer>
          <Home groups={groups} query={q} setQuery={setQ} onOpen={open} readiness={readiness} system={system} resaleOwner={resaleOwner} />
        </MainContainer>
      );
    }
    return (
      <MainContainer>
        <FrameV2 items={groups} found={found} query={q} setQuery={setQ} current={current} onOpen={open} onHome={goHome} narrow={narrow}
          pendingCount={pendingCount} owner={resaleOwner} userId={user && user.id} pageRef={panelRef}>
          {current.id === "perfil" ? <MyProfile /> : (
            <GroupPage current={current} values={values} save={save} valuesFailed={valuesFailed} retryValues={retryValues} crm={crm} admin={admin} system={system} uiV2 embedClass={classes.embed} />
          )}
        </FrameV2>
      </MainContainer>
    );
  }

  const shown = current || groups.find((g) => g.id === "prontidao") || groups[0];
  const showList = !narrow || listOnPhone || !!q.trim();
  const showPanel = !narrow || (!listOnPhone && !q.trim());
  return (
    <MainContainer>
      <MainHeader>
        <Title>Configurações</Title>
        <TextField size="small" variant="outlined" placeholder="Buscar uma configuração" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 240 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }} />
      </MainHeader>
      <div className={classes.body}>
        <div className={classes.layout}>
          {showList && <nav className={`${classes.rail} ${classes.scrollArea}`} aria-label="Grupos de configurações">
            {found.map((g, i) => {
              const Icon = g.icon;
              const sectionStart = i === 0 || found[i - 1].section !== g.section;
              const on = shown.id === g.id && !(narrow && listOnPhone);
              return (
                <React.Fragment key={g.id}>
                  {sectionStart && <div className={classes.railSection}>{g.section}</div>}
                  <button type="button" aria-current={on} className={`${classes.railBtn} ${on ? classes.railOn : ""}`} onClick={() => open(g.id)} title={g.hint}>
                    <Icon size={18} />
                    <span style={{ minWidth: 0, flex: 1 }}><span className={classes.railLabel} style={{ display: "block" }}>{g.label}</span><span className={classes.railHint}>{g.hint}</span></span>
                    {g.id === "prontidao" && pendingCount > 0 && <span className={classes.pending} aria-label={`${pendingCount} pendência(s) obrigatória(s)`}>{pendingCount}</span>}
                  </button>
                </React.Fragment>
              );
            })}
            {found.length === 0 && <div className={classes.hint} style={{ padding: 8 }}>Nada encontrado com “{q}”.</div>}
          </nav>}
          {showPanel && <div ref={panelRef} className={classes.scrollArea}><div className={`${classes.panel} ${shown.embed ? classes.panelWide : ""}`}>
            <Button className={classes.back} size="small" onClick={() => setListOnPhone(true)} style={{ justifySelf: "start", textTransform: "none" }}>Todas as configurações</Button>
            {!shown.embed && (
              <div className={classes.head}>
                <div className={classes.h}>{shown.label}</div>
                <div className={classes.sub}>{shown.hint}</div>
              </div>
            )}
            <GroupPage current={shown} values={values} save={save} valuesFailed={valuesFailed} retryValues={retryValues} crm={crm} admin={admin} system={system} uiV2={false} embedClass={classes.embed} />
          </div></div>}
        </div>
      </div>
    </MainContainer>
  );
};

export default SettingsHub;
