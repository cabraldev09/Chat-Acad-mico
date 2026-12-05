import React from "react";

// The mark of the new identity: a sculpture of translucent blue glass (the 3D picture in assets/glass, 512x512 WebP with a transparent
// background) over a soft blue glow, with its shadow on the floor. Without the picture, the same frame draws a glass tile in CSS with the
// vector icon inside, so a card never shows a hole. Decoration only: the card's title says what it is.
// To add a picture: frontend/src/assets/glass/<nome>.webp, 512x512, transparent, glass in #0b4279 with #0693e3 refraction and #7cc4ff edges.
const GlassIcon = ({ src, icon: Icon, size = 96, float = true, className = "" }) => (
  <span className={`sl-gi ${float ? "fl" : ""} ${className}`} style={{ "--gs": `${size}px` }} aria-hidden="true">
    <i className="glow" />
    {src ? <img src={src} alt="" loading="lazy" width={size} height={size} /> : <span className="tile">{Icon && <Icon size={Math.round(size * 0.42)} />}</span>}
    <i className="floor" />
  </span>
);

export default GlassIcon;
