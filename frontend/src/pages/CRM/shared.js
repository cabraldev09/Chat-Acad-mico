import React, { useEffect, useState } from "react";
import { Avatar } from "@material-ui/core";
import {
  Globe, Search, UserPlus, Flag, MapPin, Phone, Upload, Target, FileText, FileInput,
} from "lucide-react";
import { formatDistanceToNowStrict, parseISO, isPast } from "date-fns";
import { ptBR } from "date-fns/locale";

import api from "../../services/api";
import {
  WhatsAppBrand, InstagramBrand, FacebookBrand, TelegramBrand,
} from "../../icons/brands";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";
import { onColor, tint } from "../../utils/color";

// The CRM screens (board, list, funnels, lead card) all need the same lists. They are kept for the tab: a screen opens
// with the last copy at once and asks again in the background when it is older than 30 seconds. Any change to these
// lists or to the login drops the copy.
const CRM_FRESH_MS = 30000;
let crmCache = null; // { at, data: { options, courses, stages, users, tags, pipelines }, promise }
export const clearCrmOptionsCache = () => { crmCache = null; };
if (api.interceptors) {
  api.interceptors.request.use((config) => {
    const method = String(config.method || "get").toLowerCase();
    if (method !== "get" && /^\/?(crm|courses|lead-stages|tags|users|auth)\b/.test(String(config.url || ""))) clearCrmOptionsCache();
    return config;
  });
}

const loadCrmOptions = () => {
  const soft = (p, pick) => p.then(pick).catch(() => undefined);
  return Promise.all([
    soft(api.get("/crm/options"), ({ data }) => data),
    soft(api.get("/courses"), ({ data }) => data),
    soft(api.get("/lead-stages"), ({ data }) => data),
    soft(fetchAllUsersPage(), ({ data }) => data.users || []),
    soft(api.get("/tags"), ({ data }) => data),
    soft(api.get("/crm/pipelines"), ({ data }) => data || []),
  ]).then(([options, courses, stages, users, tags, pipelines]) => ({ options, courses, stages, users, tags, pipelines }));
};

export const useCrmOptions = () => {
  const start = (crmCache && crmCache.data) || {};
  const [options, setOptions] = useState(start.options || {});
  const [courses, setCourses] = useState(start.courses || []);
  const [stages, setStages] = useState(start.stages || []);
  const [users, setUsers] = useState(start.users || []);
  const [tags, setTags] = useState(start.tags || []);
  const [pipelines, setPipelines] = useState(start.pipelines || []);
  useEffect(() => {
    let alive = true;
    if (!crmCache || Date.now() - crmCache.at >= CRM_FRESH_MS) {
      const entry = { at: Date.now(), data: crmCache && crmCache.data, promise: null };
      entry.promise = loadCrmOptions().then((fresh) => {
        // a list that failed keeps the last copy
        const data = { ...(entry.data || {}) };
        Object.keys(fresh).forEach((k) => { if (fresh[k] !== undefined) data[k] = fresh[k]; });
        entry.data = data;
        return data;
      });
      crmCache = entry;
    }
    crmCache.promise.then((d) => {
      if (!alive) return;
      if (d.options) setOptions(d.options);
      if (d.courses) setCourses(d.courses);
      if (d.stages) setStages(d.stages);
      if (d.users) setUsers(d.users);
      if (d.tags) setTags(d.tags);
      if (d.pipelines) setPipelines(d.pipelines);
    });
    return () => { alive = false; };
  }, []);
  return { options, courses, stages, users, tags, pipelines };
};

const SOURCE_ICONS = {
  WhatsApp: WhatsAppBrand,
  "Anúncio no WhatsApp": WhatsAppBrand,
  Instagram: InstagramBrand,
  Facebook: FacebookBrand,
  Telegram: TelegramBrand,
  "Site / formulário": Globe,
  "Análise de aproveitamento": FileText,
  "Página de captura": FileInput,
  Google: Search,
  "Indicação": UserPlus,
  "Evento / feira": Flag,
  "Visita presencial": MapPin,
  "Ligação": Phone,
  "Importação": Upload,
};

export const SourceIcon = ({ source, size = 14 }) => {
  const Icon = SOURCE_ICONS[source] || Target;
  const brand = ["WhatsApp", "Anúncio no WhatsApp", "Instagram", "Facebook", "Telegram"].includes(source);
  return brand ? <Icon size={size} /> : <Icon size={size} strokeWidth={2} />;
};

export const scoreTone = (s) =>
  s >= 70 ? { fg: "#16a34a", bg: "rgba(22,163,74,.12)", label: "Quente" }
    : s >= 40 ? { fg: "#d97706", bg: "rgba(217,119,6,.12)", label: "Morno" }
      : { fg: "#64748b", bg: "rgba(100,116,139,.14)", label: "Frio" };

export const ScoreRing = ({ value = 0, size = 30 }) => {
  const tone = scoreTone(value);
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span title={`Pontuação ${value} · ${tone.label}`} style={{ position: "relative", width: size, height: size, display: "inline-grid", placeItems: "center", flex: "none" }}>
      <svg width={size} height={size} style={{ position: "absolute", transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone.bg} strokeWidth="3" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone.fg} strokeWidth="3" strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`} style={{ transition: "stroke-dasharray .6s var(--ease-out)" }} />
      </svg>
      <span style={{ fontSize: 10.5, fontWeight: 600, color: tone.fg }}>{value}</span>
    </span>
  );
};

export const ago = (iso) =>
  iso ? formatDistanceToNowStrict(parseISO(iso), { locale: ptBR, addSuffix: true }) : "—";

// compact "agora / 5 min / 2 h / 3 d" for tight spaces like cards
export const short = (iso) => {
  if (!iso) return "—";
  const s = (Date.now() - parseISO(iso).getTime()) / 1000;
  if (s < 60) return "agora";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
};

export const isOverdue = (iso) => !!iso && isPast(parseISO(iso));

export const initials = (name) =>
  String(name || "").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");

export const OwnerAvatar = ({ owner, size = 22 }) =>
  owner ? (
    <Avatar title={owner.name} style={{ width: size, height: size, fontSize: size * 0.45, background: "#0B4279", color: "#fff" }}>
      {initials(owner.name)}
    </Avatar>
  ) : (
    <Avatar title="Sem responsável" style={{ width: size, height: size, fontSize: size * 0.45, background: "transparent", color: "#94a3b8", border: "1px dashed #94a3b8" }}>
      ?
    </Avatar>
  );

// Small celebration when a lead is enrolled
export const burst = (x, y) => {
  const colors = ["#0B4279", "#0693E3", "#FEF84C", "#16a34a", "#f97316"];
  for (let i = 0; i < 28; i += 1) {
    const el = document.createElement("span");
    const size = 6 + Math.random() * 6;
    Object.assign(el.style, {
      position: "fixed", left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size * 0.5}px`,
      background: colors[i % colors.length], borderRadius: "2px", pointerEvents: "none", zIndex: 99999,
    });
    document.body.appendChild(el);
    const angle = Math.random() * Math.PI * 2;
    const dist = 80 + Math.random() * 140;
    el.animate(
      [
        { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist + 80}px) rotate(${Math.random() * 540}deg)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 500, easing: "cubic-bezier(.22,1,.36,1)" }
    ).onfinish = () => el.remove();
  }
};

// Where a lead is in the funnel, by colour: the same pill everywhere (board, file, tasks, lists, chat). A "lost" stage is struck lighter, a "won" one is solid.
export const StagePill = ({ stage, size = "md", solid = true, style }) => {
  if (!stage) return null;
  const color = stage.color || "#64748b";
  const small = size === "sm";
  return (
    <span
      title={`Etapa do funil: ${stage.name}`}
      style={{
        display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", fontWeight: 700, borderRadius: 999,
        fontSize: small ? 11 : 12.5, padding: small ? "1px 8px" : "3px 11px",
        background: solid ? color : tint(color, 0.16), color: solid ? onColor(color) : color,
        border: solid ? "none" : `1px solid ${tint(color, 0.45)}`, ...style,
      }}
    >
      <span style={{ width: 7, height: 7, borderRadius: "50%", background: solid ? onColor(color) : color, opacity: solid ? 0.85 : 1, flex: "none" }} />
      {stage.name}
    </span>
  );
};
