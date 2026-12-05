import React from "react";
import whatsapp from "../assets/channels3d/whatsapp.webp";
import instagram from "../assets/channels3d/instagram.webp";
import facebook from "../assets/channels3d/facebook.webp";

// The soft 3D icons of WhatsApp, Instagram and Facebook, in the style of the ones Meta shows on its own site, used only on the public site
// (the screens of the system keep icons/brands.js). They are the images supplied by the owner, not redrawn: where there is no such image
// (Messenger, Telegram) the site keeps the flat icon. Same props as brands.js (size, className, style).
const make = (src, label) =>
  React.forwardRef(function Channel3D({ size = "1em", className, style }, ref) {
    return <img ref={ref} src={src} alt={label} width={size} height={size} className={className} draggable={false} style={{ display: "block", width: size, height: size, maxWidth: "none", objectFit: "contain", userSelect: "none", ...style }} />;
  });

export const WhatsApp3D = make(whatsapp, "WhatsApp");
export const Instagram3D = make(instagram, "Instagram");
export const Facebook3D = make(facebook, "Facebook");

export default { whatsapp: WhatsApp3D, whatsapp_cloud: WhatsApp3D, instagram: Instagram3D, facebook: Facebook3D };
