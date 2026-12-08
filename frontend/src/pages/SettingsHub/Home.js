import React, { useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, InputAdornment, TextField } from "@material-ui/core";
import { AlertCircle, AlertTriangle, ChevronRight, Search, Store, UserCircle2 } from "lucide-react";

import api from "../../services/api";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import { PageHeader, SectionCard, Skeleton } from "../../components/ui";
import { SECTIONS, searchGroups } from "./groups";
import { FIX } from "./Readiness";

// Configurações, the start page (T06, ui_v2_config): a search over every group (by name and by the words of each one), one card per
// section with one sentence and how it is doing now, in plain words, and the pending items of Prontidão. Each card lists the groups this
// person may open (groups.js decides: the coordination never sees the pages of the administrator). Nothing new is asked to the server:
// the status reuses what the screens already ask (the readiness of the system, the numbers of Conexões and, for the administrator,
// the plan). On a phone this page is the list: a group opens in full, with "Voltar" back here.

const MAX_PENDING = 5;
const plural = (n, one, many) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

// the users against the limit of the plan: only the administrator asks (GET /company/plan is his, the coordination gets 403)
const usePlanUsers = (enabled) => {
  const [users, setUsers] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    api.get("/company/plan").then(({ data }) => { if (alive && data && data.usage && data.usage.users) setUsers(data.usage.users); }).catch(() => undefined);
    return () => { alive = false; };
  }, [enabled]);
  return users;
};

// the facts of a section that do not come from Prontidão (a number the person recognises)
const factOf = (name, { whatsApps, planUsers }) => {
  if (name === "Equipe" && planUsers) return planUsers.limit ? `${planUsers.used} de ${planUsers.limit} usuários do plano` : `${plural(planUsers.used, "usuário", "usuários")}, sem limite no plano`;
  if (name === "WhatsApp e custos" && Array.isArray(whatsApps)) {
    const numbers = whatsApps.filter((w) => !w.channel || w.channel === "whatsapp" || w.channel === "whatsapp_cloud");
    if (!numbers.length) return "Nenhum número de WhatsApp cadastrado";
    const on = numbers.filter((w) => w.status === "CONNECTED").length;
    return `${on} de ${numbers.length} ${numbers.length === 1 ? "número conectado" : "números conectados"}`;
  }
  return null;
};

// how a section is doing: its pending items (the first one named), or "Tudo em ordem" when it has items and none is missing
const checkOf = (section, items) => {
  if (!items || !section.checks.length) return null;
  const mine = items.filter((i) => section.checks.includes(i.key));
  if (!mine.length) return null;
  const pending = mine.filter((i) => !i.ok);
  if (!pending.length) return { tone: "won", text: section.name === "Atendimento" && mine.some((i) => i.key === "ai") ? "Tudo em ordem, com a chave da IA cadastrada" : "Tudo em ordem" };
  const required = pending.some((i) => i.level === "required");
  return { tone: required ? "lost" : "warn", text: pending.length === 1 ? `Falta: ${pending[0].label}` : `${pending.length} pendências, entre elas: ${pending[0].label}` };
};

const SectionTile = ({ section, groups, onOpen, readiness, facts, resale, onResale }) => {
  const Icon = section.icon;
  const check = checkOf(section, readiness.items);
  const fact = factOf(section.name, facts);
  return (
    <section className="cfg-card" aria-label={section.name} data-section={section.name}>
      <div className="cfg-card__top">
        <span className="cfg-card__icon" aria-hidden="true"><Icon size={20} /></span>
        <div style={{ minWidth: 0 }}>
          <h2 className="cfg-card__name">{section.name}</h2>
          <p className="cfg-card__text">{section.text}</p>
        </div>
      </div>
      {readiness.loading && section.checks.length > 0 ? <Skeleton height={14} width="60%" /> : null}
      {fact ? <div className="cfg-card__status" data-tone="muted"><span className="cfg-card__dot" aria-hidden="true" />{fact}</div> : null}
      {check ? <div className="cfg-card__status" data-tone={check.tone}><span className="cfg-card__dot" aria-hidden="true" />{check.text}</div> : null}
      <ul className="cfg-card__list">
        {groups.map((g) => (
          <li key={g.id}>
            <button type="button" className="cfg-card__link" title={g.hint} onClick={() => onOpen(g.id)}>
              <span>{g.label}</span><ChevronRight size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
        {resale ? (
          <li>
            <button type="button" className="cfg-card__link" onClick={onResale}><span>Revenda</span><Store size={15} aria-hidden="true" /></button>
          </li>
        ) : null}
      </ul>
    </section>
  );
};

// the pending items of Prontidão (required first), each with the button that leads to where it is fixed; a button to a page this
// person cannot open is left out (the item still says what is missing)
const Pending = ({ readiness, groups, onOpen }) => {
  const items = readiness.items || [];
  const pending = items.filter((i) => !i.ok).sort((a, b) => (a.level === "required" ? 0 : 1) - (b.level === "required" ? 0 : 1));
  const can = (to) => {
    const m = String(to).match(/^\/configuracoes\?secao=([\w-]+)/);
    return !m || groups.some((g) => g.id === m[1]);
  };
  const seeAll = groups.some((g) => g.id === "prontidao") ? <Button size="small" variant="outlined" onClick={() => onOpen("prontidao")} style={{ height: 34, textTransform: "none" }}>Ver a prontidão</Button> : null;
  return (
    <SectionCard
      title="Pendências"
      description={readiness.items ? (pending.length ? `${plural(pending.length, "item precisa", "itens precisam")} de atenção para a equipe usar o sistema sem surpresas.` : "Nada pendente: o sistema está pronto para a equipe usar.") : "O que falta configurar antes de a equipe usar o sistema."}
      action={seeAll}
      loading={readiness.loading}
      error={readiness.failed && !readiness.items ? "Não foi possível conferir as pendências agora." : null}
      errorText="As configurações continuam abertas. Tente de novo em instantes."
      onRetry={readiness.retry}
    >
      {pending.length ? (
        <div className="cfg-pending">
          {pending.slice(0, MAX_PENDING).map((i) => {
            const fix = FIX[i.key];
            const required = i.level === "required";
            return (
              <div key={i.key} className="cfg-pending__row">
                {required ? <AlertCircle size={18} style={{ color: "var(--ink-lost)", flex: "none" }} aria-label="Obrigatório" /> : <AlertTriangle size={18} style={{ color: "var(--ink-warn)", flex: "none" }} aria-label="Recomendado" />}
                <div className="cfg-pending__text">{i.label}<small>{i.detail}</small></div>
                {fix && can(fix[0]) ? <Button size="small" variant="outlined" component={Link} to={fix[0]} style={{ height: 34, textTransform: "none" }}>{fix[1]}</Button> : null}
              </div>
            );
          })}
          {pending.length > MAX_PENDING ? <div style={{ fontSize: 13, color: "var(--text-2)", paddingTop: 8 }}>E mais {pending.length - MAX_PENDING} em Prontidão do sistema.</div> : null}
        </div>
      ) : null}
    </SectionCard>
  );
};

const Home = ({ groups, query, setQuery, onOpen, readiness, system, resaleOwner }) => {
  const { whatsApps } = useContext(WhatsAppsContext) || {};
  const planUsers = usePlanUsers(system);
  const searching = !!query.trim();
  const listed = groups.filter((g) => g.id !== "perfil" && g.id !== "revenda");
  const found = searchGroups(listed, query);
  // the resale is a shortcut for its owner only (in a search, only when the words find it)
  const resale = resaleOwner && groups.some((g) => g.id === "revenda") && (!searching || searchGroups(groups.filter((g) => g.id === "revenda"), query).length > 0);
  const cards = SECTIONS.map((s) => ({ section: s, groups: found.filter((g) => g.section === s.name), resale: s.name === "Sistema" && resale }))
    .filter((c) => c.groups.length || c.resale);
  const hasProfile = groups.some((g) => g.id === "perfil");
  return (
    <div className="cfg-home v2-screen" data-testid="settings-home">
      <PageHeader level={1} spacing={0} title="Configurações" description="Como o sistema funciona para a sua equipe. Escolha uma área ou busque pelo que quer mudar."
        actions={hasProfile ? <Button variant="outlined" startIcon={<UserCircle2 size={16} aria-hidden="true" />} onClick={() => onOpen("perfil")} style={{ height: 40, textTransform: "none" }}>Meu perfil</Button> : null} />
      <div className="cfg-home__search">
        <TextField fullWidth size="small" variant="outlined" placeholder="Buscar uma configuração" value={query} inputProps={{ "aria-label": "Buscar uma configuração" }}
          onChange={(e) => { const v = e.target.value; setQuery(v); }}
          InputProps={{ style: { height: 40, background: "var(--surface)" }, startAdornment: <InputAdornment position="start"><Search size={16} aria-hidden="true" /></InputAdornment> }} />
      </div>
      {!searching && <Pending readiness={readiness} groups={groups} onOpen={onOpen} />}
      {cards.length ? (
        <div className="cfg-home__grid">
          {cards.map((c) => (
            <SectionTile key={c.section.name} section={c.section} groups={c.groups} onOpen={onOpen} readiness={readiness} facts={{ whatsApps, planUsers }} resale={c.resale} onResale={() => onOpen("revenda")} />
          ))}
        </div>
      ) : (
        <div role="status" style={{ fontSize: 14, color: "var(--text-2)" }}>Nada encontrado com “{query}”. Tente outra palavra, como horário, boleto ou modelo.</div>
      )}
    </div>
  );
};

export default Home;
