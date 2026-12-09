import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

import NumberTicker from "../NumberTicker";

// ---- PageHeader: the title of a screen, one line saying what it is for, and the actions on the right.
// `description` (or the older `subtitle`) is the one line; `level` is the heading level (1 on a page of its own, 2 inside a frame that
// already has an h1). The actions keep the height of the fields (--ctl-h): a field and a button side by side line up.
export const PageHeader = ({ title, description, subtitle, actions, level = 1, children, className, spacing = 20 }) => {
  const H = `h${Math.min(6, Math.max(1, level))}`;
  const text = description || subtitle;
  return (
    <header className={`ui-page-header${className ? ` ${className}` : ""}`} style={spacing ? { marginBottom: spacing } : undefined}>
      <div className="ui-page-header__text">
        <H className="ui-page-header__title">{title}</H>
        {text ? <p className="ui-page-header__desc">{text}</p> : null}
        {children}
      </div>
      {actions ? <div className="ui-page-header__actions">{actions}</div> : null}
    </header>
  );
};

// ---- SectionCard: one block of a page (a card with a thin border, no shadow): title, one line, an action on the right, and the
// three states built in. loading draws the shape of what comes (Skeleton), error says so with "Tentar de novo" (ErrorState, onRetry),
// empty says why there is nothing (EmptyState). Without any of them, the children.
export const SectionCard = ({ title, description, action, loading, error, onRetry, errorText, empty, emptyTitle = "Nada por aqui ainda.", emptyText, emptyAction, children, id, className, style, "aria-label": ariaLabel }) => {
  const heading = title ? <h3 className="ui-section-card__title">{title}</h3> : null;
  let body = children;
  if (error) body = <ErrorState compact title={typeof error === "string" ? error : "Não foi possível carregar."} text={errorText} onRetry={onRetry} />;
  else if (loading) {
    body = (
      <div style={{ display: "grid", gap: 10 }} aria-busy="true" aria-label="Carregando">
        {[88, 72, 56].map((w) => <Skeleton key={w} width={`${w}%`} height={14} />)}
      </div>
    );
  } else if (empty) body = <EmptyState title={emptyTitle} text={emptyText} action={emptyAction} />;
  return (
    <section id={id} className={`ui-section-card${className ? ` ${className}` : ""}`} style={style} aria-label={ariaLabel || (typeof title === "string" ? title : undefined)}>
      {(title || description || action) && (
        <div className="ui-section-card__head">
          <div className="ui-section-card__text">
            {heading}
            {description ? <p className="ui-section-card__desc">{description}</p> : null}
          </div>
          {action ? <div className="ui-section-card__action">{action}</div> : null}
        </div>
      )}
      {body !== undefined && body !== null && body !== false ? <div className="ui-section-card__body">{body}</div> : null}
    </section>
  );
};

// ---- Section: a titled block (a card) with an optional action; `flat` leaves the card out
export const Section = ({ title, hint, icon, action, flat, children, style }) => (
  <section className={flat ? undefined : "ui-card"} style={{ padding: flat ? 0 : "18px 20px", minWidth: 0, ...style }}>
    {(title || action) && (
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 650, display: "flex", alignItems: "center", gap: 8, letterSpacing: "-0.01em" }}>{icon}{title}</h2>
          {hint ? <div style={{ marginTop: 3, fontSize: 12.5, color: "var(--text-2)" }}>{hint}</div> : null}
        </div>
        {action}
      </div>
    )}
    {children}
  </section>
);

// ---- StatCard: one number at a glance (the value is neutral; colour only when it means something)
export const StatCard = ({ label, value, unit, delta, hint, icon, tone, onClick, format }) => {
  const Tag = onClick ? "button" : "div";
  const up = typeof delta === "number" ? delta > 0 : null;
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick} className={`ui-card ui-lift${onClick ? " ui-press" : ""}`}
      style={{ padding: "16px 18px", textAlign: "left", font: "inherit", color: "inherit", display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12.5, fontWeight: 550, color: "var(--text-2)", minHeight: 28 }}>
        <span>{label}</span>
        {icon ? <span style={{ display: "inline-grid", placeItems: "center", width: 28, height: 28, borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--line)", color: "var(--text-2)" }}>{icon}</span> : null}
      </div>
      <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.15, fontVariantNumeric: "tabular-nums", color: tone || undefined }}>
        {typeof value === "number" && !format ? <NumberTicker value={value} /> : format ? format(value) : value}
        {unit ? <span style={{ fontSize: 14, fontWeight: 600, opacity: 0.6, marginLeft: 4 }}>{unit}</span> : null}
      </div>
      {(delta !== undefined && delta !== null) || hint ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, opacity: 0.85 }}>
          {typeof delta === "number" ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 2, fontWeight: 700, padding: "1px 7px", borderRadius: 999, background: up ? "color-mix(in srgb, var(--c-won) 14%, transparent)" : delta < 0 ? "color-mix(in srgb, var(--c-lost) 14%, transparent)" : "var(--track)", color: up ? "var(--c-won)" : delta < 0 ? "var(--c-lost)" : "inherit" }}>
              {up ? <ArrowUpRight size={12} /> : delta < 0 ? <ArrowDownRight size={12} /> : <Minus size={12} />}{Math.abs(delta)}%
            </span>
          ) : null}
          {hint ? <span style={{ opacity: 0.8 }}>{hint}</span> : null}
        </div>
      ) : null}
    </Tag>
  );
};

// ---- EmptyState: when there is nothing to show, say why and what to do
export const EmptyState = ({ icon, title, text, action }) => (
  <div style={{ textAlign: "center", padding: "32px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
    {icon ? <div style={{ width: 44, height: 44, borderRadius: 12, display: "grid", placeItems: "center", background: "var(--surface-2)", border: "1px solid var(--line)", color: "var(--text-2)" }}>{icon}</div> : null}
    <div style={{ fontWeight: 650, fontSize: 14.5 }}>{title}</div>
    {text ? <div style={{ fontSize: 13, color: "var(--text-2)", maxWidth: 420 }}>{text}</div> : null}
    {action}
  </div>
);

// ---- ErrorState: a load that failed is never shown as "empty" or as an endless "loading": it says so and offers to try again
export const ErrorState = ({ title = "Não foi possível carregar.", text = "Confira a conexão e tente de novo.", onRetry, compact = false }) => (
  <div role="alert" style={{ textAlign: "center", padding: compact ? "14px 12px" : "32px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
    <div style={{ fontWeight: 650, fontSize: 14.5 }}>{title}</div>
    {text ? <div style={{ fontSize: 13, color: "var(--text-2)", maxWidth: 420 }}>{text}</div> : null}
    {onRetry ? (
      <button type="button" onClick={onRetry} style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 32, border: "1px solid var(--line-strong)", background: "var(--surface)", borderRadius: 8, padding: "0 12px", font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "inherit" }}>
        Tentar de novo
      </button>
    ) : null}
  </div>
);

// ---- Skeleton: the shape of what is loading
export const Skeleton = ({ width = "100%", height = 16, style }) => <div className="ui-skeleton" style={{ width, height, ...style }} />;
export const SkeletonCards = ({ n = 4, height = 110 }) => (
  <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
    {Array.from({ length: n }).map((_, i) => <Skeleton key={i} height={height} style={{ borderRadius: 16 }} />)}
  </div>
);

// ---- Segmented: pill tabs whose indicator slides to the active one. items = [[key, label, count?]]
export const Segmented = ({ items, value, onChange, label = "Seções" }) => {
  const refs = useRef({});
  const [ind, setInd] = useState({ left: 4, width: 0 });
  useLayoutEffect(() => {
    const el = refs.current[value];
    if (el) setInd({ left: el.offsetLeft, width: el.offsetWidth });
  }, [value, items.length]);
  return (
    <div className="ui-seg" role="tablist" aria-label={label}>
      <span className="ui-seg-ind" style={{ left: ind.left, width: ind.width }} />
      {items.map(([k, text, count]) => (
        <button key={k} ref={(el) => { refs.current[k] = el; }} type="button" role="tab" aria-selected={value === k} className="ui-seg-btn" onClick={() => onChange(k)}>
          {text}{count ? <span style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 700, padding: "1px 7px", borderRadius: 999, background: "color-mix(in srgb, var(--c-leads) 16%, transparent)", color: "var(--c-leads)" }}>{count}</span> : null}
        </button>
      ))}
    </div>
  );
};

export { default as SubNav } from "./SubNav";
// StatTile (recharts) and FilterBar (the period picker of the boards) are imported from their own files
// ("components/ui/StatTile", "components/ui/FilterBar"): this barrel is loaded by the menu and stays light.
