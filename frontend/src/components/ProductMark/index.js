import React from "react";

// The mark of the product, Ingressa: a speech balloon (the conversation in every channel) with an arrow going up (the lead climbing the
// funnel to the enrollment) and an amber dot (the new message nobody leaves unanswered). The same drawing is the icon of the tab and of the
// installed app (utils/brandIcon.js, public/favicon.svg).
//   tone="color": blue balloon, white arrow (light surfaces); tone="white": white balloon, arrow in `ink` (blue and dark surfaces)
// With `label` it is an image with that name for screen readers; without it, a decoration hidden from them.
export const PRODUCT_NAME = "Ingressa";
export const PRODUCT_BLUE = "#2F5BFF";
export const PRODUCT_AMBER = "#FFB547";
export const BALLOON = "M32 10H68Q90 10 90 32V52Q90 74 68 74H44L24 90L26 73Q10 68 10 52V32Q10 10 32 10Z";
export const ARROW = "M50 60V29M37 42L50 29L63 42";

const ProductMark = ({ size = 24, tone = "color", ink = PRODUCT_BLUE, label, className, style }) => {
  const white = tone === "white";
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      style={{ flexShrink: 0, display: "block", ...style }}
      focusable="false"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": "true" })}
    >
      <path d={BALLOON} fill={white ? "#FFFFFF" : PRODUCT_BLUE} />
      <path d={ARROW} fill="none" stroke={white ? ink : "#FFFFFF"} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="73" cy="28" r="6" fill={PRODUCT_AMBER} />
    </svg>
  );
};

// the mark and the name side by side, as the logo of the product ("ingressa" in lower case, as in the logo)
export const ProductLogo = ({ height = 32, tone = "color", style, className }) => (
  <span
    className={className}
    role="img"
    aria-label={PRODUCT_NAME}
    style={{ display: "inline-flex", alignItems: "center", gap: Math.round(height * 0.28), height, alignSelf: "flex-start", userSelect: "none", ...style }}
  >
    {/* the blue balloon reads on light and on dark surfaces alike; only the name changes color */}
    <ProductMark size={height} />
    <span
      aria-hidden="true"
      style={{ fontWeight: 750, fontSize: Math.max(14, Math.round(height * 0.8)), letterSpacing: "-0.045em", lineHeight: 1, color: tone === "white" ? "#FFFFFF" : "#0F1B3D", whiteSpace: "nowrap" }}
    >
      ingressa
    </span>
  </span>
);

export default ProductMark;
