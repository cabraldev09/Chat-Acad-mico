import React from "react";

// The round seal of the identity: a light disc with the text running around the edge (SVG textPath) and a small vector icon in the middle,
// turning slowly (it stops with reduced motion and off screen). The text is read once by screen readers through the title.
let n = 0;
const Seal = ({ text, icon: Icon, size = 132, className = "" }) => {
  const id = React.useMemo(() => `sl-seal-${++n}`, []);
  const words = `${text} · `;
  return (
    <span className={`sl-seal ${className}`} style={{ "--ss": `${size}px` }} role="img" aria-label={text}>
      <svg viewBox="0 0 120 120" className="ring" aria-hidden="true">
        <defs><path id={id} d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" /></defs>
        <text><textPath href={`#${id}`} startOffset="0" textLength="274" lengthAdjust="spacing">{words.toUpperCase()}</textPath></text>
      </svg>
      {Icon && <span className="mid" aria-hidden="true"><Icon size={Math.round(size * 0.22)} /></span>}
    </span>
  );
};

export default Seal;
