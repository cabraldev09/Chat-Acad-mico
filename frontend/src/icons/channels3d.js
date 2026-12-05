import React from "react";

// Soft 3D versions of the channel icons, drawn for the public site only (the screens of the system keep icons/brands.js).
// A rounded tile with a gradient, a light edge on top, a soft shadow below and the glyph in white (Instagram and Messenger glyphs follow the same idea).
// Same props as brands.js (size, className, style). Gradient ids are fixed and unique per icon.
const Tile = React.forwardRef(function Tile({ id, size = "1em", className, style, from, to, label, children }, ref) {
  return (
    <svg ref={ref} role="img" aria-label={label} viewBox="0 0 48 48" width={size} height={size} className={className} style={style}>
      <defs>
        <linearGradient id={`c3d-${id}-bg`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <linearGradient id={`c3d-${id}-hi`} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <filter id={`c3d-${id}-sh`} x="-30%" y="-20%" width="160%" height="170%">
          <feDropShadow dx="0" dy="2.2" stdDeviation="1.8" floodColor={to} floodOpacity="0.38" />
        </filter>
      </defs>
      <rect x="4" y="3.5" width="40" height="40" rx="12" fill={`url(#c3d-${id}-bg)`} filter={`url(#c3d-${id}-sh)`} />
      <rect x="4.6" y="4" width="38.8" height="19" rx="11.4" fill={`url(#c3d-${id}-hi)`} />
      <rect x="4.5" y="4" width="39" height="39" rx="11.5" fill="none" stroke="#fff" strokeOpacity="0.28" />
      {children}
    </svg>
  );
});

const mk = (id, from, to, label, glyph) =>
  React.forwardRef(function Channel3D(props, ref) {
    return <Tile ref={ref} id={id} from={from} to={to} label={label} {...props}>{glyph}</Tile>;
  });

export const WhatsApp3D = mk("wa", "#5CF28A", "#12A84A", "WhatsApp", (
  <g fill="#fff">
    <path d="M24 11.5a12.4 12.4 0 0 0-10.7 18.6L11.7 36l6-1.6A12.4 12.4 0 1 0 24 11.5Zm0 2.4a10 10 0 1 1-5.2 18.5l-.4-.2-3.3.9.9-3.2-.3-.4A10 10 0 0 1 24 13.9Z" />
    <path d="M19.6 18.7c-.3-.6-.6-.6-.9-.6h-.7c-.3 0-.7.1-1 .5-.4.4-1.3 1.3-1.3 3.1s1.3 3.6 1.5 3.8c.2.3 2.6 4.1 6.4 5.6 3.1 1.2 3.800 1 4.500.9.700-.1 2.200-.9 2.500-1.800.3-.9.3-1.600.2-1.800-.1-.2-.3-.3-.7-.5l-2.300-1.100c-.3-.1-.6-.2-.8.200-.2.300-.9 1.100-1.100 1.300-.2.200-.4.300-.7.100-.4-.2-1.500-.5-2.800-1.700-1-.9-1.700-2-1.900-2.400-.2-.4 0-.6.200-.8l.5-.6c.2-.2.200-.4.400-.6.100-.3.100-.5 0-.7l-1-2.400Z" />
  </g>
));

export const Instagram3D = mk("ig", "#FFB347", "#C2257A", "Instagram", (
  <g fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round">
    <rect x="12.5" y="12" width="23" height="23" rx="7" />
    <circle cx="24" cy="23.5" r="5.4" />
    <circle cx="31" cy="16.6" r="0.9" fill="#fff" stroke="none" />
  </g>
));

export const Messenger3D = mk("ms", "#2EC6FF", "#7B3BF5", "Messenger", (
  <g fill="#fff">
    <path d="M24 11.5c-6.900 0-12.200 5.100-12.200 11.700 0 3.400 1.400 6.300 3.700 8.300.2.200.3.400.3.700l.1 2.600c0 .8.800 1.300 1.500 1l2.900-1.300c.2-.1.500-.1.700-.1.900.2 2 .4 3 .4 6.900 0 12.200-5.100 12.200-11.700S30.900 11.500 24 11.500Z" />
    <polygon points="13.8,27.6 20.4,18 25.3,22.4 33.2,18 26.6,27.6 21.8,23.2" fill="#7B3BF5" />
  </g>
));

export const Telegram3D = mk("tg", "#52CBFF", "#1687D6", "Telegram", (
  <g>
    <path d="M12.200 23.300 33.600 15c1-.4 1.900.2 1.600 1.700l-3.600 17c-.3 1.200-1 1.500-2 .9l-5.500-4-2.600 2.600c-.3.300-.5.500-1.100.5l.4-5.600 10.200-9.200c.4-.4-.1-.6-.7-.2L18.700 27l-5.400-1.700c-1.200-.4-1.200-1.200.3-1.800Z" fill="#fff" />
  </g>
));

export const Facebook3D = mk("fb", "#4C9BFF", "#0A4FD6", "Facebook", (
  <path d="M26.300 36V25h3.700l.6-4.300h-4.300v-2.700c0-1.200.4-2.100 2.100-2.100h2.300v-3.800c-.4 0-1.800-.2-3.300-.2-3.300 0-5.500 2-5.500 5.700v3.100H18V25h3.900v11h4.400Z" fill="#fff" />
));

export default { whatsapp: WhatsApp3D, whatsapp_cloud: WhatsApp3D, instagram: Instagram3D, messenger: Messenger3D, telegram: Telegram3D, facebook: Facebook3D };
