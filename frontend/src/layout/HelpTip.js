import React from "react";
import { useLocation } from "react-router-dom";
import { Lightbulb, X } from "lucide-react";

import useHelpTips from "./useHelpTips";
import { tipFor } from "./helpTips";

// O aviso de ajuda da tela aberta (ESP-025, T01): uma linha no alto, com o botão "Não mostrar de novo". Usa o visual dos avisos do topo.
const HelpTip = () => {
  const { pathname } = useLocation();
  const { loaded, dismissed, dismiss } = useHelpTips();
  const tip = tipFor(pathname);
  // nothing until the preferences are read (it would flash and go away for who dismissed it)
  if (!tip || !loaded || dismissed.includes(tip.key)) return null;
  return (
    <div className="notice" data-tone="info" role="note" aria-label={`Dica: ${tip.title}`} data-testid="help-tip">
      <span className="notice-ico" aria-hidden="true"><Lightbulb size={16} /></span>
      <span className="notice-text" style={{ whiteSpace: "normal" }}><b>{tip.title}.</b> {tip.text}</span>
      <button type="button" className="notice-btn" onClick={() => dismiss(tip.key)}>Não mostrar de novo</button>
      <button type="button" className="notice-x" aria-label="Fechar a dica" title="Fechar a dica" onClick={() => dismiss(tip.key)}><X size={16} aria-hidden="true" /></button>
    </div>
  );
};

export default HelpTip;
