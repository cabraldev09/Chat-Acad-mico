import React, { useMemo } from "react";
import clsx from "clsx";
import { makeStyles } from "@material-ui/core/styles";
import ListSubheader from "@material-ui/core/ListSubheader";

import MenuSearch from "./MenuSearch";
import { buildMenu, flatMenu } from "./menuModel";

// O menu lateral novo (ESP-025, T01, atrás da chave ui_v2_menu): os mesmos itens do menu de sempre, agora em grupos com título
// (Atendimento, CRM, Cursos e alunos, Tutoria, Automação e IA, Análises, Administração), com a busca rápida no alto. Quem escolhe o que
// aparece é o modelo (menuModel.js); este arquivo só desenha. O link de cada item é o mesmo ListItemLink do menu de sempre.
const useStyles = makeStyles((theme) => ({
  root: { display: "grid", gap: 0, minWidth: 0, "@media (pointer: coarse)": { "& a": { minHeight: "var(--touch-min, 44px)" } } },
  group: { margin: 0, padding: 0, listStyle: "none", minWidth: 0 },
  label: { padding: theme.spacing(1.25, 1.25, 0.25), lineHeight: 1.4, fontSize: 12, fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: "rgba(255,255,255,.72)" },
  rule: { height: 1, margin: theme.spacing(1, 1.5), background: "rgba(255,255,255,.14)", border: 0 },
}));

// the little number or dot beside an item (the colors come from the same classes as the menu of always)
const Adornment = ({ item, classes, collapsed }) => {
  if (item.dot) return <span className={classes.connectionDot} title={item.dot.title} />;
  if (item.badge) return <span className={classes.countBadge} style={item.badge.tone === "alert" ? { background: "var(--c-lost)", color: "white" } : undefined} title={item.badge.title}>{item.badge.text}</span>;
  return null;
};

const MenuV2 = ({ ctx, Link, legacyClasses, collapsed }) => {
  const classes = useStyles();
  const groups = useMemo(() => buildMenu(ctx), [ctx]);
  const all = useMemo(() => flatMenu(groups), [groups]);
  return (
    <div className={clsx("v2-screen", classes.root)} data-testid="menu-v2">
      <MenuSearch items={all} collapsed={collapsed} />
      {groups.map((g, gi) => (
        <section key={g.id} className={classes.group} aria-label={g.label || "Início"}>
          {g.label && !collapsed ? <ListSubheader disableSticky component="h2" className={classes.label}>{g.label}</ListSubheader> : null}
          {g.label && collapsed && gi > 0 ? <hr className={classes.rule} aria-hidden="true" /> : null}
          {g.items.map((item) => {
            const Icon = item.icon;
            const adornment = Adornment({ item, classes: legacyClasses, collapsed });
            return <Link key={item.id} to={item.to} alsoActive={item.alsoActive} primary={item.label} icon={<Icon className="ico" />} collapsed={collapsed} adornment={adornment} />;
          })}
        </section>
      ))}
    </div>
  );
};

export default MenuV2;
