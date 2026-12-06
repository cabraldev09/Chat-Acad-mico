import React from "react";

import "./brand-loader.css";

// The loading sign of the whole system: a ring in the colors of the company (--company-brand, set by CompanyContext) whose arc
// runs and stretches. The same ring is the mark of the sign-in screens (BrandRings), so waiting looks like the brand.
//   <BrandLoader />                    a block centered in its space (a list, a card)
//   <BrandLoader inline size={18} />   inside a line of text or a button
//   <BrandLoader screen />             the whole screen (the app opening, a public page loading)
// It says "Carregando" to screen readers; the movement stops for people who asked their system for less motion.
const BrandLoader = ({ size = 40, screen = false, inline = false, label = "Carregando", className = "", style }) => {
  const ring = (
    <svg className="bl-ring" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <circle className="bl-track" cx="24" cy="24" r="20" />
      <circle className="bl-arc" cx="24" cy="24" r="20" />
    </svg>
  );
  if (inline) {
    return <span className={`bl-inline ${className}`} style={style} role="status" aria-label={label}>{ring}</span>;
  }
  return (
    <div className={`${screen ? "bl-screen" : "bl-block"} ${className}`} style={style} role="status" aria-live="polite" aria-label={label}>
      {ring}
    </div>
  );
};

export default BrandLoader;
