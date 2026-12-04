import React from "react";

import "./brand-rings.css";

// The mark of the sign-in screens (it took the place of the star of the old campaign art): rings in orbit, each with an arc of
// light and a point riding it, like conversations around the same center. Drawn in SVG with the colors of the company, so a new
// client gets its own color with no image to make. tone="dark" for navy surfaces (light lines), "light" for white ones.
// It is a decoration: hidden from screen readers; the slow turn stops for people who asked for less motion.
const RINGS = [
  { r: 46, arc: 70, dur: 38, dot: 0 },
  { r: 34, arc: 52, dur: 26, dot: 120, reverse: true },
  { r: 22, arc: 34, dur: 18, dot: 240 },
];

const BrandRings = ({ size = 320, tone = "dark", center = true, className = "", style }) => (
  <svg className={`br-rings br-${tone} ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false" style={style}>
    {RINGS.map(({ r, arc, dur, dot, reverse }) => {
      const len = 2 * Math.PI * r;
      return (
        <g key={r} className="br-orbit" style={{ animationDuration: `${dur}s`, animationDirection: reverse ? "reverse" : "normal" }}>
          <circle className="br-track" cx="50" cy="50" r={r} />
          <circle className="br-arc" cx="50" cy="50" r={r} strokeDasharray={`${(arc / 360) * len} ${len}`} transform={`rotate(${dot - 90} 50 50)`} />
          <circle className="br-dot" cx={50 + r * Math.cos(((dot + arc - 90) * Math.PI) / 180)} cy={50 + r * Math.sin(((dot + arc - 90) * Math.PI) / 180)} r="1.7" />
        </g>
      );
    })}
    {center && <circle className="br-core" cx="50" cy="50" r="3.4" />}
  </svg>
);

export default BrandRings;
