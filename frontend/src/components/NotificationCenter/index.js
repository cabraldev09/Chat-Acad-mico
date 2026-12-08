import React, { useCallback, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { AlertTriangle, ArrowLeft, BellRing, CheckCheck, Clock3, Archive, FileText, GraduationCap, Info, ListTodo, Settings2, TrendingUp, Users, Wallet, WifiOff } from "lucide-react";

import api from "../../services/api";
import openSocket from "../../services/socket-io";
import { noticeToast } from "../../utils/modernToast";
import { alreadyHere, batchToast } from "../../utils/toastBatch";
import useUiV2 from "../../hooks/useUiV2";
import { ErrorState, Skeleton } from "../ui";

// The bell's "Avisos": what the system told this person (a task given to them, a lead the AI handed over, a proposal opened, a fee paid, a
// number down...). They stay until read, so nothing is lost while the person is away from the screen. The server sends only the person's own.
const LEVEL = {
  urgent: { color: "#dc2626", Icon: AlertTriangle },
  warning: { color: "#d97706", Icon: BellRing },
  info: { color: "#0b6bcb", Icon: Info },
};
// the icon says what it is about at a glance; the color says how urgent it is
const KIND_ICON = {
  task_assigned: ListTodo, task_soon: Clock3, proposal_viewed: FileText, payment_paid: Wallet, budget: Wallet, safety_paused: WifiOff,
  whatsapp: WifiOff, sla_soon: Clock3, unassigned: Users, training: GraduationCap, operation: AlertTriangle, weekly_coaching: TrendingUp,
};
// the kinds that already have their own pop-up elsewhere (no second pop-up for the same thing: the late lead had two cards, "Atenção"
// and "Algo deu errado"), and the ones that only go to the bell (the daily line of forgotten conversations, the weekly training)
const HAS_TOAST = new Set(["task_assigned", "ai_handoff", "budget", "onboarding_late", "sla_breached", "sla_escalated", "sla_forgotten", "weekly_coaching"]);

const when = (iso) => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "agora";
  if (mins < 60) return `há ${mins} min`;
  if (mins < 24 * 60) return `há ${Math.round(mins / 60)} h`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

export const useNotices = () => {
  const history = useHistory();
  const [state, setState] = useState({ list: null, unread: 0, failed: false });
  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/notifications", { params: { limit: 40 } });
      setState({ list: data.notifications || [], unread: data.unread || 0, failed: false });
    } catch (_) {
      setState((s) => ({ ...s, list: s.list || [], failed: true }));
    }
  }, []);
  useEffect(() => {
    load();
    const socket = openSocket();
    socket.on("notification", (data) => {
      const n = data && data.notification;
      if (!n) return;
      setState((s) => ({ ...s, list: [n, ...(s.list || []).filter((x) => x.id !== n.id)].slice(0, 40), unread: s.unread + 1 }));
      if (HAS_TOAST.has(n.kind) || alreadyHere(n.link)) return;
      // the same card everywhere: its title, one sentence and the button to where it is solved; every pop-up closes by itself
      // (the urgent one stays longer, 15 s); the notice stays in the bell until read. Several of the same kind at once: one card
      batchToast(`notice:${n.kind}`, n, (items) => {
        if (items.length === 1) {
          const [one] = items;
          noticeToast({ id: `notice-${one.id}`, title: one.title, body: one.body, level: one.level, actionLabel: "Abrir", onAction: one.link ? () => { window.dispatchEvent(new CustomEvent("openNotice", { detail: one })); } : null });
          return;
        }
        const urgent = items.some((i) => i.level === "urgent");
        noticeToast({
          id: `notice-batch-${items[0].id}`,
          title: `${items.length} avisos novos`,
          body: items.slice(0, 2).map((i) => i.title).join(" · ") + (items.length > 2 ? ` e mais ${items.length - 2}` : ""),
          level: urgent ? "urgent" : items[0].level,
          actionLabel: "Ver avisos",
          onAction: () => window.dispatchEvent(new CustomEvent("openNoticeBell")),
        });
      });
    });
    const again = () => load();
    window.addEventListener("socketReconnected", again);
    return () => { socket.disconnect(); window.removeEventListener("socketReconnected", again); };
  }, [load]);
  const markRead = async (n) => {
    if (n.readAt) return;
    setState((s) => ({ ...s, list: s.list.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)), unread: Math.max(0, s.unread - 1) }));
    try { await api.put(`/notifications/${n.id}/read`); } catch (_) { load(); }
  };
  const markAll = async () => {
    setState((s) => ({ ...s, list: (s.list || []).map((x) => ({ ...x, readAt: x.readAt || new Date().toISOString() })), unread: 0 }));
    try { await api.put("/notifications/read-all"); } catch (_) { load(); }
  };
  // "Limpar": the read notices leave the bell (the server keeps the record); the unread ones stay
  const clearRead = async () => {
    setState((s) => ({ ...s, list: (s.list || []).filter((x) => !x.readAt) }));
    try { await api.put("/notifications/clear"); } catch (_) { load(); }
  };
  // the button of a pop-up opens the notice the same way a click on the bell does
  useEffect(() => {
    const open = (e) => {
      const n = e.detail;
      if (!n) return;
      if (!n.readAt) {
        setState((s) => ({ ...s, list: (s.list || []).map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)), unread: Math.max(0, s.unread - 1) }));
        api.put(`/notifications/${n.id}/read`).catch(() => undefined);
      }
      if (n.link) history.push(n.link);
    };
    window.addEventListener("openNotice", open);
    return () => window.removeEventListener("openNotice", open);
  }, [history]);
  return { ...state, reload: load, markRead, markAll, clearRead };
};

const dayOf = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Hoje";
  if (d.toDateString() === yesterday.toDateString()) return "Ontem";
  return "Antes";
};
const pill = (on) => ({ border: 0, borderRadius: 999, padding: "4px 11px", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", background: on ? "color-mix(in srgb, var(--accent, #0B4279) 12%, transparent)" : "transparent", color: on ? "var(--accent, #0B4279)" : "var(--text-2, #64748b)" });

// The list of the bell: grouped by day (Hoje, Ontem, Antes), the unread first in weight and with a dot, an icon of what it is about,
// "há X min", a filter for the unread only and "Marcar todos como lidos". A click marks it read and opens where it is solved.
const NoticeListLegacy = ({ notices, onNavigate }) => {
  const history = useHistory();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const { list, unread, failed, markRead, markAll, reload } = notices;
  if (list === null) return <div style={{ padding: 16, fontSize: 13, color: "var(--text-2, #64748b)" }}>Carregando os avisos...</div>;
  if (failed && !list.length) {
    return (
      <div style={{ padding: 16, fontSize: 13 }}>
        Não foi possível carregar os avisos. <button type="button" onClick={reload} style={{ border: 0, background: "none", color: "var(--accent, #0B4279)", font: "inherit", fontWeight: 600, cursor: "pointer", padding: 0 }}>Tentar de novo</button>
      </div>
    );
  }
  if (!list.length) return <div style={{ padding: 16, fontSize: 13, color: "var(--text-2, #64748b)" }}>Nenhum aviso por enquanto. Tarefas novas, leads encaminhados, propostas abertas e alertas da equipe aparecem aqui.</div>;
  const shown = onlyUnread ? list.filter((n) => !n.readAt) : list;
  const groups = ["Hoje", "Ontem", "Antes"].map((label) => ({ label, items: shown.filter((n) => dayOf(n.createdAt) === label) })).filter((g) => g.items.length);
  // the cards of the Notification Center of the Mac: icon of the kind in a rounded square, title in bold with the time on the right, the
  // text under it; grouped by day, with the filter of the unread ones
  return (
    <div>
      <div className="mac-notes-head" style={{ gap: 8, flexWrap: "wrap", paddingLeft: 10 }}>
        <span style={{ display: "flex", gap: 4 }}>
          <button type="button" onClick={() => setOnlyUnread(false)} aria-pressed={!onlyUnread} style={pill(!onlyUnread)}>Todos</button>
          <button type="button" onClick={() => setOnlyUnread(true)} aria-pressed={onlyUnread} style={pill(onlyUnread)}>Não lidos{unread ? ` ${unread}` : ""}</button>
        </span>
        {unread > 0 && (
          <button type="button" className="mac-notes-clear" onClick={markAll}>
            <CheckCheck size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Marcar todos como lidos
          </button>
        )}
      </div>
      {groups.length === 0 && <div style={{ padding: 16, fontSize: 13, color: "var(--text-2, #64748b)" }}>Tudo lido.</div>}
      {groups.map((g) => (
        <div key={g.label}>
          <div style={{ padding: "6px 14px 2px", fontSize: 11.5, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--text-2, #64748b)" }}>{g.label}</div>
          <div className="mac-notes">
            {g.items.map((n) => {
              const { color, Icon: LevelIcon } = LEVEL[n.level] || LEVEL.info;
              const Icon = KIND_ICON[n.kind] || LevelIcon;
              return (
                <button key={n.id} type="button" className={`mac-note${n.readAt ? " is-read" : ""}`}
                  onClick={() => { markRead(n); if (n.link) { history.push(n.link); if (onNavigate) onNavigate(); } }}>
                  <span className="mac-note-icon" style={{ background: `linear-gradient(160deg, ${color}, ${color}cc)` }} aria-hidden="true"><Icon size={16} /></span>
                  <span className="mac-note-text">
                    <span className="mac-note-head">
                      <span className="mac-note-title">{n.title}</span>
                      <span className="mac-note-time">{when(n.createdAt)}</span>
                      {!n.readAt && <span aria-label="Não lido" style={{ width: 8, height: 8, borderRadius: 99, background: color, flex: "none", alignSelf: "center" }} />}
                    </span>
                    {n.body && <span className="mac-note-body">{n.body}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

// ---- the list of the new bell (ESP-025, T15, behind the key ui_v2_menu; off, the list above is shown as it always was) -------------------------
// Two tabs (Todas and Não lidas, with the count), "Marcar todas como lidas", a skeleton while it loads, an error with retry and a text for each
// empty case. The data and the actions are the same (useNotices): only the look and the semantics change. An unread notice is bold, has a dot AND
// is read as "Não lida" (never only the color).
const TONE = { urgent: "lost", warning: "warn", info: "info" };
const headBtn = (on) => ({ display: "inline-flex", alignItems: "center", gap: 6, minHeight: "var(--ctl-h, 40px)", padding: "0 10px", border: 0, background: "transparent", color: on ? "var(--text-1)" : "var(--text-3)", font: "inherit", fontSize: "var(--fs-sm, 14px)", fontWeight: 600, cursor: on ? "pointer" : "default" });
const TAB_IDS = ["todas", "naolidas"];

// "Avisos" settings of the bell: one switch per kind of notice the person already received (on = shows in the bell). An urgent notice
// always shows. Saved in the person's own preferences (PUT /notifications/preferences); the list of the bell is read again after a change.
export const NoticeSettings = ({ onBack, onChanged }) => {
  const [state, setState] = useState({ kinds: null, failed: false, saving: null });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, failed: false }));
    try {
      const { data } = await api.get("/notifications/preferences");
      setState({ kinds: data.kinds || [], failed: false, saving: null });
    } catch (_) {
      setState({ kinds: null, failed: true, saving: null });
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  const toggle = async (kind) => {
    const kinds = state.kinds || [];
    const next = kinds.map((k) => (k.kind === kind ? { ...k, muted: !k.muted } : k));
    setState((s) => ({ ...s, kinds: next, saving: kind }));
    try {
      const { data } = await api.put("/notifications/preferences", { muted: next.filter((k) => k.muted).map((k) => k.kind) });
      setState({ kinds: data.kinds || next, failed: false, saving: null });
      if (onChanged) onChanged();
    } catch (_) {
      setState((s) => ({ ...s, kinds, saving: null }));
      noticeToast({ id: "notice-settings-error", title: "Não foi possível salvar o ajuste.", body: "Tente de novo em instantes.", level: "warning" });
    }
  };
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 8px", minHeight: "var(--touch-min, 44px)", borderBottom: "1px solid var(--line)" }}>
        <button type="button" onClick={onBack}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: "var(--ctl-h, 40px)", padding: "0 10px", border: 0, background: "transparent", color: "var(--text-1)", font: "inherit", fontSize: "var(--fs-sm, 14px)", fontWeight: 600, cursor: "pointer" }}>
          <ArrowLeft size={14} aria-hidden="true" />Voltar aos avisos
        </button>
      </div>
      <div style={{ padding: "10px 14px 4px", fontSize: "var(--fs-xs, 12px)", color: "var(--text-2)" }}>Escolha o que aparece no sino. Avisos urgentes aparecem sempre.</div>
      {state.kinds === null && !state.failed ? (
        <div aria-busy="true" data-testid="notice-settings-loading" style={{ display: "grid", gap: 8, padding: 12 }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={40} style={{ borderRadius: 10 }} />)}</div>
      ) : state.failed ? (
        <ErrorState compact title="Não foi possível carregar os ajustes." onRetry={load} />
      ) : state.kinds.length === 0 ? (
        <div role="status" style={{ padding: 16, fontSize: "var(--fs-sm, 14px)", color: "var(--text-2)" }}>Você ainda não recebeu avisos. Os tipos aparecem aqui assim que chegarem.</div>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {state.kinds.map((k) => (
            <li key={k.kind} style={{ borderBottom: "1px solid var(--line)" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 12, minHeight: "var(--touch-min, 44px)", padding: "6px 14px", cursor: "pointer", fontSize: "var(--fs-sm, 14px)" }}>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{k.label}</span>
                <input type="checkbox" role="switch" aria-checked={!k.muted} checked={!k.muted} disabled={state.saving === k.kind} onChange={() => toggle(k.kind)}
                  style={{ width: 20, height: 20, flex: "none", accentColor: "var(--accent)", cursor: "pointer" }} />
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const NoticeListV2 = ({ notices, onNavigate }) => {
  const history = useHistory();
  const [tab, setTab] = useState("todas");
  const [settings, setSettings] = useState(false);
  const { list, unread, failed, markRead, markAll, reload, clearRead } = notices;
  const onKeys = (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const at = TAB_IDS.indexOf(tab);
    const next = e.key === "Home" ? 0 : e.key === "End" ? TAB_IDS.length - 1 : (at + (e.key === "ArrowRight" ? 1 : TAB_IDS.length - 1)) % TAB_IDS.length;
    setTab(TAB_IDS[next]);
    const el = document.getElementById(`notice-tab-${TAB_IDS[next]}`);
    if (el) el.focus();
  };

  if (settings) return <NoticeSettings onBack={() => setSettings(false)} onChanged={reload} />;
  if (list === null) {
    return <div aria-busy="true" data-testid="notices-loading" style={{ display: "grid", gap: 8, padding: 12 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={56} style={{ borderRadius: 10 }} />)}</div>;
  }
  if (failed && !list.length) return <ErrorState compact title="Não foi possível carregar os avisos." onRetry={reload} />;

  const shown = tab === "naolidas" ? list.filter((n) => !n.readAt) : list;
  const hasRead = list.some((n) => n.readAt);
  const groups = ["Hoje", "Ontem", "Antes"].map((label) => ({ label, items: shown.filter((n) => dayOf(n.createdAt) === label) })).filter((g) => g.items.length);
  const tabBtn = (id, label, count) => (
    <button key={id} type="button" role="tab" id={`notice-tab-${id}`} aria-selected={tab === id} aria-controls="notice-panel" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}
      style={{ minHeight: "var(--touch-min, 44px)", padding: "0 14px", border: 0, borderBottom: `2px solid ${tab === id ? "var(--accent)" : "transparent"}`, background: "transparent", color: tab === id ? "var(--text-1)" : "var(--text-2)", font: "inherit", fontSize: "var(--fs-sm, 14px)", fontWeight: 600, cursor: "pointer" }}>
      {label}{count > 0 ? <span className="v2-chip" data-tone={id === "naolidas" ? "info" : "muted"} style={{ marginLeft: 6 }}>{count}</span> : null}
    </button>
  );
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", padding: "0 8px", borderBottom: "1px solid var(--line)" }}>
        <div role="tablist" aria-label="Avisos" onKeyDown={onKeys} style={{ display: "flex" }}>
          {tabBtn("todas", "Todas", list.length)}
          {tabBtn("naolidas", "Não lidas", unread)}
        </div>
        <span style={{ display: "flex", alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" onClick={markAll} disabled={unread === 0} style={headBtn(unread > 0)}>
            <CheckCheck size={14} aria-hidden="true" />Marcar todas como lidas
          </button>
          <button type="button" onClick={clearRead} disabled={!hasRead} title="Tira do sino os avisos já lidos" style={headBtn(hasRead)}>
            <Archive size={14} aria-hidden="true" />Limpar lidas
          </button>
          <button type="button" onClick={() => setSettings(true)} aria-label="Ajustes dos avisos" title="Ajustes dos avisos" style={headBtn(true)}>
            <Settings2 size={14} aria-hidden="true" />
          </button>
        </span>
      </div>
      <div role="tabpanel" id="notice-panel" aria-labelledby={`notice-tab-${tab}`}>
        {list.length === 0 ? (
          <div role="status" style={{ padding: 16, fontSize: "var(--fs-sm, 14px)", color: "var(--text-2)" }}>Nenhum aviso por enquanto. Tarefas novas, leads encaminhados, propostas abertas e alertas da equipe aparecem aqui.</div>
        ) : groups.length === 0 ? (
          <div role="status" style={{ padding: 16, display: "grid", gap: 8, justifyItems: "start", fontSize: "var(--fs-sm, 14px)", color: "var(--text-2)" }}>
            <span>Nenhum aviso não lido. Tudo em dia.</span>
            <button type="button" onClick={() => setTab("todas")} style={{ minHeight: "var(--ctl-h, 40px)", padding: "0 12px", border: "1px solid var(--line-strong)", borderRadius: "var(--radius-ctl, 8px)", background: "var(--surface)", color: "inherit", font: "inherit", fontWeight: 600, cursor: "pointer" }}>Ver todas</button>
          </div>
        ) : groups.map((g) => (
          <section key={g.label} aria-label={g.label}>
            <h3 style={{ margin: 0, padding: "10px 14px 2px", fontSize: "var(--fs-xs, 12px)", fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--text-2)" }}>{g.label}</h3>
            {g.items.map((n) => {
              const tone = TONE[n.level] || "info";
              const Icon = KIND_ICON[n.kind] || (LEVEL[n.level] || LEVEL.info).Icon;
              const unreadOne = !n.readAt;
              return (
                <button key={n.id} type="button" data-unread={unreadOne ? "true" : "false"} onClick={() => { markRead(n); if (n.link) { history.push(n.link); if (onNavigate) onNavigate(); } }}
                  style={{ display: "flex", alignItems: "flex-start", gap: 12, width: "100%", minHeight: "var(--touch-min, 44px)", padding: "10px 14px", border: 0, borderBottom: "1px solid var(--line)", background: unreadOne ? "var(--accent-soft)" : "transparent", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer" }}>
                  <span aria-hidden="true" style={{ display: "inline-grid", placeItems: "center", width: 32, height: 32, borderRadius: 10, flex: "none", color: `var(--ink-${tone})`, background: `color-mix(in srgb, var(--c-${tone === "info" ? "leads" : tone}) var(--tint, 15%), transparent)` }}><Icon size={16} /></span>
                  <span style={{ display: "grid", gap: 2, minWidth: 0, flex: 1 }}>
                    <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: "var(--fs-sm, 14px)", fontWeight: unreadOne ? 600 : 400, overflowWrap: "anywhere" }}>
                        {unreadOne ? <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Não lida: </span> : null}{n.title}
                      </span>
                      <span style={{ flex: "none", fontSize: "var(--fs-xs, 12px)", color: "var(--text-2)" }}>{when(n.createdAt)}</span>
                      {unreadOne ? <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: `var(--ink-${tone})`, flex: "none", alignSelf: "center" }} /> : null}
                    </span>
                    {n.body ? <span style={{ fontSize: "var(--fs-xs, 12px)", color: "var(--text-2)", overflowWrap: "anywhere" }}>{n.body}</span> : null}
                  </span>
                </button>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
};

// the list of the bell: the new one with the key ui_v2_menu on, the one of always otherwise
export const NoticeList = (props) => (useUiV2("menu") ? <NoticeListV2 {...props} /> : <NoticeListLegacy {...props} />);
