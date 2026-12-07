import React, { useState } from "react";
import { IconButton, Popover } from "@material-ui/core";
import { HelpCircle } from "lucide-react";

// Boletos limpos (T17, PR 4): o parágrafo de cada área vai para o "?"; na tela fica só a linha que evita erro. Sem `clean` (chave
// desligada) é o parágrafo de sempre.
export const AreaHint = ({ clean, area, line = "", className, children }) => {
  const [anchor, setAnchor] = useState(null);
  if (!clean) return <div className={className}>{children}</div>;
  return (
    <div className={className} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      {line && <span>{line}</span>}
      <IconButton size="small" style={{ width: 40, height: 40 }} aria-label={`Ajuda: ${area}`} aria-haspopup="dialog" aria-expanded={!!anchor} onClick={(e) => setAnchor(e.currentTarget)}><HelpCircle size={18} aria-hidden="true" /></IconButton>
      <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: "bottom", horizontal: "left" }}>
        <div role="dialog" aria-label={`Ajuda: ${area}`} style={{ padding: 16, width: 340, maxWidth: "calc(100vw - 48px)", fontSize: 13.5, lineHeight: 1.5 }}>{children}</div>
      </Popover>
    </div>
  );
};
