import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { Popover, makeStyles } from "@material-ui/core";
import { HelpCircle } from "lucide-react";

import { useCompany } from "../context/Company/CompanyContext";
import useHelpTips from "./useHelpTips";
import { tipFor } from "./helpTips";

// O botão de ajuda do rodapé do menu novo (ESP-025, T01): a dica da tela aberta (mesmo dispensada), o contato do suporte da empresa e a busca de telas.
export const OPEN_SEARCH_EVENT = "menu-search:open";

const useStyles = makeStyles((theme) => ({
  button: { display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", minHeight: "var(--touch-min, 44px)", margin: theme.spacing(0.5, 0), padding: "0 12px", border: 0, borderRadius: theme.borderRadius.small, background: "transparent", color: "rgba(255,255,255,.82)", font: "inherit", fontSize: 14, cursor: "pointer", textAlign: "left",
    "&:hover": { background: "rgba(255,255,255,.1)", color: "white" } },
  label: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  paper: { width: 320, maxWidth: "calc(100vw - 24px)", padding: theme.spacing(2), display: "grid", gap: theme.spacing(1.5) },
  title: { margin: 0, fontSize: "var(--fs-md, 16px)", fontWeight: 600 },
  text: { margin: 0, fontSize: "var(--fs-sm, 14px)", color: "var(--text-2)" },
  action: { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: "var(--ctl-h, 40px)", padding: "0 12px", borderRadius: "var(--radius-ctl, 8px)", border: "1px solid var(--line-strong)", background: "var(--surface)", color: "inherit", font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer" },
}));

const HelpButton = ({ collapsed }) => {
  const classes = useStyles();
  const { pathname } = useLocation();
  const { company } = useCompany();
  const { dismissed, restore } = useHelpTips();
  const [anchor, setAnchor] = useState(null);
  const tip = tipFor(pathname);
  const hidden = !!(tip && dismissed.includes(tip.key));
  const contact = [company.supportEmail, company.supportPhone].filter(Boolean);
  const close = () => setAnchor(null);
  return (
    <>
      <button type="button" className={classes.button} aria-label="Ajuda desta tela" aria-haspopup="dialog" aria-expanded={!!anchor} title="Ajuda desta tela" onClick={(e) => { e.stopPropagation(); setAnchor(e.currentTarget); }}>
        <HelpCircle size={collapsed ? 20 : 16} aria-hidden="true" />
        {!collapsed && <span className={classes.label}>Ajuda</span>}
      </button>
      <Popover open={!!anchor} anchorEl={anchor} onClose={close} anchorOrigin={{ vertical: "top", horizontal: "right" }} transformOrigin={{ vertical: "bottom", horizontal: "left" }} classes={{ paper: classes.paper }} onClick={(e) => e.stopPropagation()}>
        <h2 className={classes.title}>{tip ? `Ajuda: ${tip.title}` : "Ajuda"}</h2>
        <p className={classes.text}>{tip ? tip.text : "Esta tela não tem uma dica própria. Use a busca para achar outra tela."}</p>
        {hidden && <button type="button" className={classes.action} onClick={() => { restore(tip.key); close(); }}>Mostrar a dica desta tela de novo</button>}
        <button type="button" className={classes.action} onClick={() => { close(); window.dispatchEvent(new Event(OPEN_SEARCH_EVENT)); }}>Buscar uma tela</button>
        <p className={classes.text}>
          {contact.length ? <>Suporte: {company.supportEmail ? <a href={`mailto:${company.supportEmail}`}>{company.supportEmail}</a> : null}{company.supportEmail && company.supportPhone ? " ou " : ""}{company.supportPhone || ""}.</> : "O contato do suporte é cadastrado pela administração em Configurações, na aba Empresa."}
        </p>
      </Popover>
    </>
  );
};

export default HelpButton;
