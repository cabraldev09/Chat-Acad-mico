import React from "react";
import symbolColor from "../../assets/ingressa-symbol.svg";
import symbolWhite from "../../assets/ingressa-symbol-white.svg";

// The brand of the platform (Ingressa): a doorway (the way in, "ingressar") that forms an "i", with a small amber speech bubble as its dot
// (the conversation that leads in).
// tone="color": blue symbol, navy text (light surfaces); tone="white": white symbol and text (dark surfaces).
// The navy of the text can be changed by a surface with --ingressa-ink (the login in the dark theme uses white).
// text={false}: only the symbol. The text is Sora Bold, loaded by index.html (and by the site page).
const NAVY = "#0F1B3D";

const IngressaLogo = ({ height = 36, tone = "color", text = true, style, className }) => (
  <span
    className={className}
    role="img"
    aria-label="Ingressa"
    style={{ display: "inline-flex", alignItems: "center", gap: Math.round(height * 0.26), height, userSelect: "none", ...style }}
  >
    <img src={tone === "white" ? symbolWhite : symbolColor} alt="" aria-hidden="true" draggable={false} style={{ height, width: height, display: "block", pointerEvents: "none" }} />
    {text && (
      <span aria-hidden="true" style={{ fontFamily: "Sora, Inter, sans-serif", fontWeight: 700, fontSize: Math.round(height * 0.78), letterSpacing: "-0.045em", lineHeight: 1, color: tone === "white" ? "#fff" : `var(--ingressa-ink, ${NAVY})` }}>
        ingressa
      </span>
    )}
  </span>
);

export default IngressaLogo;
