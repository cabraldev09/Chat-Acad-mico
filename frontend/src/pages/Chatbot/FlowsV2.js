import React, { useContext, useMemo, useRef, useState } from "react";
import { Link, useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import { Menu, MenuItem } from "@material-ui/core";
import { AlertTriangle, CheckCircle2, Copy, Download, FileInput, MessageSquare, MoreVertical, Pencil, Plus, RefreshCw, Trash2, Workflow, Zap } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog, promptDialog } from "../../components/ConfirmDialog";
import { saveBlob } from "../../utils/saveBlob";
import { i18n } from "../../translate/i18n";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import "../../styles/automacoes-v2.css";

// Automações, lista nova (paridade A5, chave ui_v2_automacoes): os fluxos por grupo (painel ao lado no computador, seletor no celular),
// busca, ligar e desligar na própria linha (publicar e despublicar, as mesmas regras de sempre), duplicar, exportar, importar, mover de
// grupo e excluir. O quadro (FlowBuilder) e os gatilhos não mudam.
export const t = (key, values) => i18n.t(`automacoes.${key}`, { ...(values || {}), interpolation: { escapeValue: false } });

const ALL = "__all";
const NONE = "__none";
export const EXPORT_FORMAT = "chat-academico/automacao";

// the groups with how many flows each; "Sem grupo" last
export const groupsOf = (rows) => {
  const map = new Map();
  rows.forEach((f) => { const k = f.folder || NONE; map.set(k, (map.get(k) || 0) + 1); });
  const named = [...map.entries()].filter(([k]) => k !== NONE).sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  return [...named, ...(map.has(NONE) ? [[NONE, map.get(NONE)]] : [])];
};

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// only the server of an address goes in the file (scheme, host and port): a key can be written in the path, in "user:password@" or in the
// query (with or without "="), so all of that stays out. An address that is not one leaves empty.
export const addressOnly = (url) => {
  try {
    const u = new URL(String(url || "").trim());
    if (!/^https?:$/.test(u.protocol)) return "";
    return `${u.protocol}//${u.host}/`;
  } catch (e) {
    return "";
  }
};

// what goes in the file: the flow as it is drawn and the number it answers on, with no password or API key. By type of block: the API block
// leaves with its headers empty, only the server of its address and no body (a key can be written there); the tools of an AI stage leave
// with their header value empty and only the server of the address.
export const exportable = (flow) => ({
  formato: EXPORT_FORMAT,
  versao: 1,
  name: flow.name,
  description: flow.description || "",
  folder: flow.folder || "",
  whatsappId: flow.whatsappId || null,
  entry: flow.entry,
  graph: {
    ...flow.graph,
    nodes: (flow.graph && flow.graph.nodes ? flow.graph.nodes : []).map((n) => {
      const d = n.data || {};
      if (n.type === "webhook") {
        return { ...n, data: { ...d, url: addressOnly(d.url), body: "", headers: Array.isArray(d.headers) ? d.headers.map((h) => (h ? { ...h, value: "" } : h)) : d.headers } };
      }
      if (n.type === "stage" && Array.isArray(d.http)) {
        return { ...n, data: { ...d, http: d.http.map((x) => (x ? { ...x, headerValue: "", url: addressOnly(x.url) } : x)) } };
      }
      return n;
    }),
  },
});

// a file of this system, or null; the number it answered on stays only when that number exists here (else: every number, said on screen)
export const readExport = (text, connectionIds = []) => {
  try {
    const j = JSON.parse(text);
    if (!j || j.formato !== EXPORT_FORMAT || !j.graph || !Array.isArray(j.graph.nodes) || !String(j.name || "").trim()) return null;
    const whatsappId = j.whatsappId && connectionIds.map(Number).includes(Number(j.whatsappId)) ? Number(j.whatsappId) : null;
    // the file had a number that does not exist here (a flow that was already for every number is not "lost")
    const lostConnection = !!j.whatsappId && !whatsappId;
    return { name: String(j.name).slice(0, 80), description: String(j.description || "").slice(0, 200), folder: String(j.folder || "").slice(0, 40), whatsappId, entry: j.entry, graph: j.graph, lostConnection };
  } catch (e) {
    return null;
  }
};

const fileName = (name) => `${fold(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "automacao"}.json`;

const ENTRY = { first_message: "Primeira mensagem", keyword: "Palavra-chave", any: "Primeira mensagem", any_message: "Qualquer mensagem", manual: "Por gatilho ou à mão" };

const FlowsV2 = ({ rows, failed, onRetry, reload, onNew }) => {
  const history = useHistory();
  const [group, setGroup] = useState(ALL);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(null);
  const [menu, setMenu] = useState(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef(null);
  const { whatsApps } = useContext(WhatsAppsContext) || {};
  const connections = Array.isArray(whatsApps) ? whatsApps : [];
  const where = (f) => {
    const c = f.whatsappId ? connections.find((w) => Number(w.id) === Number(f.whatsappId)) : null;
    return f.whatsappId ? t("onConnection", { name: c ? c.name : `#${f.whatsappId}` }) : t("onAll");
  };
  const list = rows || [];
  const groups = useMemo(() => groupsOf(list), [list]);
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return list.filter((f) => (group === ALL || (f.folder || NONE) === group) && (!q || fold(f.name).includes(q)));
  }, [list, group, query]);
  const label = (k) => (k === ALL ? t("all") : k === NONE ? t("noGroup") : k);

  const toggle = async (f) => {
    const on = f.status === "published";
    // both ways ask: turning on puts the current drawing (also changes not turned on yet) in front of real people, on the number it is for
    const ok = on
      ? await confirmDialog({ title: t("offTitle"), message: t("offText"), confirmText: t("offConfirm") })
      : await confirmDialog({ title: t("onTitle", { name: f.name }), message: t("onText", { where: where(f) }), confirmText: t("onConfirm") });
    if (!ok) return;
    setBusy(f.id);
    try {
      await api.post(`/flows/${f.id}/${on ? "unpublish" : "publish"}`, {});
      toast.success(on ? t("turnedOff") : t("turnedOn"));
      await reload();
    } catch (e) {
      const issues = e && e.response && e.response.data && e.response.data.issues;
      if (issues) toast.error(t("hasErrors", { count: issues.filter((i) => i.level === "error").length }));
      else toastError(e);
    }
    setBusy(null);
  };
  const duplicate = async (f) => {
    setMenu(null);
    try { await api.post(`/flows/${f.id}/duplicate`); toast.success(t("duplicated")); await reload(); } catch (e) { toastError(e); }
  };
  const exportFlow = async (f) => {
    setMenu(null);
    try {
      const { data } = await api.get(`/flows/${f.id}`);
      saveBlob(new Blob([JSON.stringify(exportable(data), null, 2)], { type: "application/json" }), fileName(f.name));
      toast.success(t("exported"));
    } catch (e) { toastError(e); }
  };
  const move = async (f) => {
    setMenu(null);
    const typed = await promptDialog({ title: t("moveTitle"), label: t("moveLabel"), defaultValue: f.folder || "" });
    if (typed === null || typed === undefined) return;
    try { await api.put(`/flows/${f.id}`, { folder: String(typed) }); toast.success(t("moved")); await reload(); } catch (e) { toastError(e); }
  };
  const remove = async (f) => {
    setMenu(null);
    const ok = await confirmDialog({ title: t("removeTitle", { name: f.name }), message: t("removeText"), confirmText: t("remove"), tone: "danger" });
    if (!ok) return;
    try { await api.delete(`/flows/${f.id}`); toast.success(t("removed")); await reload(); } catch (e) { toastError(e); }
  };
  const importFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    try {
      const parsed = readExport(await file.text(), connections.map((w) => w.id));
      if (!parsed) { toast.error(t("importBad")); setImporting(false); return; }
      const { lostConnection, ...body } = parsed;
      const { data } = await api.post("/flows", body);
      toast.success(`${t("imported")} ${lostConnection ? `${t("importAll")} ` : ""}${t("importSecrets")}`, { autoClose: 9000 });
      history.push(`/chatbot/${data.id}`);
    } catch (err) { toastError(err); }
    setImporting(false);
  };

  return (
    <div className="au v2-screen">
      <nav className="au-side" aria-label={t("groups")}>
        <p className="au-side-title">{t("groups")}</p>
        {[[ALL, list.length], ...groups].map(([k, n]) => (
          <button key={k} type="button" className="au-group" aria-current={group === k} onClick={() => setGroup(k)}>
            <span>{label(k)}</span><span className="au-count">{n}</span>
          </button>
        ))}
      </nav>
      <div className="au-main">
        <div className="au-start">
          {[["blank", Plus, "startBlank"], ["template", Workflow, "startTemplate"], ["ai", MessageSquare, "startAi"]].map(([mode, Icon, key]) => (
            <button key={mode} type="button" className="au-start-card" onClick={() => onNew(group === ALL || group === NONE ? "" : group, mode)}>
              <Icon size={18} aria-hidden="true" /><span><b>{t(key)}</b><span className="au-start-text">{t(`${key}Text`)}</span></span>
            </button>
          ))}
          <Link className="au-start-card" to="/crm/automatizar">
            <Zap size={18} aria-hidden="true" /><span><b>{t("funnel")}</b><span className="au-start-text">{t("funnelText")}</span></span>
          </Link>
        </div>
        <div className="au-tools">
          <input className="au-input" type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(e) => { const v = e.target.value; setQuery(v); }} />
          <select className="au-select" aria-label={t("groups")} value={group} onChange={(e) => { const v = e.target.value; setGroup(v); }}>
            {[[ALL, list.length], ...groups].map(([k, n]) => <option key={k} value={k}>{`${label(k)} (${n})`}</option>)}
          </select>
          <button type="button" className="au-btn" onClick={() => fileRef.current && fileRef.current.click()} disabled={importing}>
            <FileInput size={16} aria-hidden="true" />{importing ? t("importing") : t("import")}
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importFile} data-testid="au-file" />
          <button type="button" className="au-btn au-btn-main" onClick={() => onNew(group === ALL || group === NONE ? "" : group)}>
            <Plus size={16} aria-hidden="true" />{t("newFlow")}
          </button>
        </div>

        {failed ? (
          <div className="au-error" role="alert">
            <span>{t("error")}</span>
            <button type="button" className="au-btn" onClick={onRetry}><RefreshCw size={14} aria-hidden="true" />{t("retry")}</button>
          </div>
        ) : !rows ? (
          <div aria-busy="true" aria-label={t("loading")} style={{ display: "grid", gap: 8 }}>
            {[0, 1, 2].map((i) => <span key={i} className="au-skel" />)}
          </div>
        ) : !shown.length ? (
          <p className="au-note">{!list.length ? t("emptyAll") : query.trim() ? t("noMatch") : t("empty")}</p>
        ) : (
          <ul className="au-list">
            {shown.map((f) => {
              const on = f.status === "published";
              return (
                <li key={f.id} className="au-row" data-flow={f.id}>
                  <button type="button" role="switch" className="au-switch" aria-checked={on} disabled={busy === f.id}
                    aria-label={on ? t("turnOff", { name: f.name }) : t("turnOn", { name: f.name })} onClick={() => toggle(f)} />
                  <div style={{ minWidth: 0 }}>
                    <p className="au-row-name" title={f.name}>{f.name}</p>
                    <p className="au-row-sub">
                      <span className="v2-chip" data-tone={on ? "won" : "muted"}>{on ? <CheckCircle2 size={12} aria-hidden="true" /> : null}{on ? t("on") : t("off")}</span>
                      {on && f.changed ? <span className="v2-chip" data-tone="warn">{t("pending")}</span> : null}
                      {f.errors > 0 ? <span className="v2-chip" data-tone="lost"><AlertTriangle size={12} aria-hidden="true" />{t("errors", { count: f.errors })}</span> : null}
                      <span>{ENTRY[f.entry && f.entry.type] || ""}</span>
                      <span>{t("blocks", { count: f.blocks })}</span>
                      {f.stats ? <span>{t("stats", { started: f.stats.started, waiting: f.stats.waiting })}</span> : null}
                      <span>{where(f)}</span>
                      {group === ALL && f.folder ? <span>· {f.folder}</span> : null}
                    </p>
                  </div>
                  <div className="au-row-acts">
                    <button type="button" className="au-btn" onClick={() => history.push(`/chatbot/${f.id}`)}><Pencil size={14} aria-hidden="true" />{t("open")}</button>
                    <button type="button" className="au-btn v2-touch" aria-label={t("more", { name: f.name })} onClick={(e) => setMenu({ anchor: e.currentTarget, flow: f })}><MoreVertical size={16} aria-hidden="true" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Menu anchorEl={menu && menu.anchor} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => duplicate(menu.flow)}><Copy size={15} style={{ marginRight: 8 }} aria-hidden="true" />{t("duplicate")}</MenuItem>
        <MenuItem onClick={() => exportFlow(menu.flow)}><Download size={15} style={{ marginRight: 8 }} aria-hidden="true" />{t("export")}</MenuItem>
        <MenuItem onClick={() => move(menu.flow)}><FileInput size={15} style={{ marginRight: 8 }} aria-hidden="true" />{t("move")}</MenuItem>
        <MenuItem onClick={() => remove(menu.flow)}><Trash2 size={15} style={{ marginRight: 8 }} aria-hidden="true" />{t("remove")}</MenuItem>
      </Menu>
    </div>
  );
};

export default FlowsV2;
