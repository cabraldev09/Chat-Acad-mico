import React from "react";
import logoColor from "../../assets/meta-logo.svg";
import logoWhite from "../../assets/meta-logo-white.svg";

// The logo of Meta, as supplied (the infinity symbol and the word), with no change of shape or color; tone="white" only turns the dark word white for dark surfaces.
// Used only where the text says the integration is with the APIs of Meta. It is not a partner seal: the footer still says the product is independent.
const MetaLogo = ({ height = 14, tone = "color", style, className }) => (
  <img
    className={className}
    src={tone === "white" ? logoWhite : logoColor}
    alt="Meta"
    draggable={false}
    style={{ height, width: "auto", display: "inline-block", verticalAlign: "middle", userSelect: "none", ...style }}
  />
);

export default MetaLogo;
