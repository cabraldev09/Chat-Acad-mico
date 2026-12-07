import React, { useState } from "react";
import { Button, Menu, MenuItem, makeStyles } from "@material-ui/core";
import { ArrowLeft, ChevronDown, Send, Settings } from "lucide-react";

// A navegação dos Boletos limpos (T17, PR 3): no lugar das sete abas, "Preparar envio" (três passos, com o que falta em cada um) e o menu
// "Ajustes". Nada novo no servidor: cada destino é a mesma área de antes e as contagens vêm da relação já carregada.
const useStyles = makeStyles((theme) => ({
  actions: { display: "flex", flexWrap: "wrap", gap: "var(--sp-2)", marginLeft: "auto" },
  action: { height: "var(--ctl-h)", [theme.breakpoints.down("xs")]: { height: "var(--touch-min)" } },
  head: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--sp-2)", minWidth: 0 },
  title: { margin: 0, fontSize: "var(--fs-md)", fontWeight: 600 },
  steps: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "var(--sp-2)", margin: 0, padding: 0, listStyle: "none" },
  step: { width: "100%", minHeight: "var(--touch-min)", display: "grid", gap: 2, textAlign: "left", padding: "var(--sp-2) var(--sp-3)", borderRadius: 10, border: "1px solid var(--line-strong)", background: "var(--surface)", color: "var(--text-1)", font: "inherit", fontSize: "var(--fs-sm)", cursor: "pointer" },
  on: { background: "var(--accent-softer)", borderColor: "var(--accent-strong)", fontWeight: 600 },
  left: { fontSize: "var(--fs-xs)", fontWeight: 400, color: "var(--text-2)" },
}));

export const SEND_TABS = ["importar", "conferir", "lotes"];
export const SETTINGS_TABS = ["config", "janelas"];
const SETTINGS_TITLE = { config: "Polos e números", janelas: "Janelas do SIAA" };

// quem vê cada passo é quem via a aba: importar só o administrador, conferir todos menos a secretaria, lotes todos
export const sendSteps = ({ admin, desk, cycle, counts = {}, loose = 0, batches = [] }) => {
  const stopped = (status) => batches.filter((b) => b.status === status).length;
  const draft = stopped("rascunho");
  const waiting = stopped("aguardando");
  const lots = [draft ? `${draft} em rascunho` : "", waiting ? `${waiting} aguardando aprovação` : ""].filter(Boolean).join(", ");
  return [
    admin && { tab: "importar", label: "Importar", left: !cycle ? "nada importado" : counts.semBoleto ? `${counts.semBoleto} ativo(s) sem boleto` : "ninguém sem boleto" },
    !desk && { tab: "conferir", label: "Conferir PDFs", left: !cycle ? "nada importado" : loose ? `${loose} para conferir` : "nada a conferir" },
    { tab: "lotes", label: "Lotes", left: !cycle ? "nada importado" : lots || (batches.length ? "nenhum parado" : "nenhum lote") },
  ].filter(Boolean);
};

export const BoardActions = ({ admin, showSend, firstStep, onOpen }) => {
  const classes = useStyles();
  const [menu, setMenu] = useState(null);
  const pick = (tab) => { setMenu(null); onOpen(tab); };
  return (
    <div className={classes.actions}>
      {showSend && <Button variant="contained" color="primary" className={classes.action} startIcon={<Send size={16} aria-hidden="true" />} onClick={() => onOpen(firstStep)}>{admin ? "Preparar envio" : "Envio do mês"}</Button>}
      <Button variant="outlined" className={classes.action} startIcon={<Settings size={16} aria-hidden="true" />} endIcon={<ChevronDown size={16} aria-hidden="true" />} aria-haspopup="menu" onClick={(e) => setMenu(e.currentTarget)}>Ajustes</Button>
      <Menu open={!!menu} anchorEl={menu} onClose={() => setMenu(null)} getContentAnchorEl={null} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
        {admin && <MenuItem onClick={() => pick("config")}>{SETTINGS_TITLE.config}</MenuItem>}
        <MenuItem onClick={() => pick("janelas")}>{SETTINGS_TITLE.janelas}</MenuItem>
      </Menu>
    </div>
  );
};

export const BoardSubHeader = ({ tab, steps, admin, backText, onBack, onStep }) => {
  const classes = useStyles();
  const sending = SEND_TABS.includes(tab);
  return (
    <nav aria-label={sending ? "Passos do envio" : "Ajustes dos boletos"} style={{ display: "grid", gap: "var(--sp-2)", minWidth: 0 }}>
      <div className={classes.head}>
        <Button className={classes.action} startIcon={<ArrowLeft size={16} aria-hidden="true" />} onClick={onBack}>{backText}</Button>
        <h2 className={classes.title}>{sending ? (admin ? "Preparar envio" : "Envio do mês") : SETTINGS_TITLE[tab]}</h2>
      </div>
      {sending && (
        <ol className={classes.steps}>
          {steps.map((s, i) => (
            <li key={s.tab}>
              <button type="button" className={`${classes.step} ${s.tab === tab ? classes.on : ""}`} aria-current={s.tab === tab ? "step" : undefined} onClick={() => onStep(s.tab)}>
                <span>{i + 1}. {s.label}</span><span className={classes.left}>{s.left}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </nav>
  );
};
