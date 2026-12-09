// The icon of the browser tab and of the installed app: a rounded square in the color of the company with the rings of the brand
// (BrandRings) in white. The same drawing is in public/favicon.svg (the default color); the app swaps it for the company color.
export const brandIconSvg = (color = "#0B4279", { maskable = false } = {}) => {
  const pad = maskable ? 0 : 4;
  const radius = maskable ? 0 : 22;
  const s = maskable ? 0.62 : 0.78; // a maskable icon keeps its drawing inside the safe circle
  const t = (50 - 50 * s).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
    + `<rect x="${pad}" y="${pad}" width="${100 - pad * 2}" height="${100 - pad * 2}" rx="${radius}" fill="${color}"/>`
    + `<g transform="translate(${t} ${t}) scale(${s})" fill="none" stroke-linecap="round">`
    + `<circle cx="50" cy="50" r="40" stroke="#fff" stroke-opacity=".28" stroke-width="5"/>`
    + `<circle cx="50" cy="50" r="40" stroke="#fff" stroke-width="9" stroke-dasharray="80 252" transform="rotate(-150 50 50)"/>`
    + `<circle cx="50" cy="50" r="22" stroke="#fff" stroke-opacity=".28" stroke-width="5"/>`
    + `<circle cx="50" cy="50" r="22" stroke="#7cc4ff" stroke-width="9" stroke-dasharray="44 139" transform="rotate(30 50 50)"/>`
    + `<circle cx="50" cy="50" r="7" fill="#fff" stroke="none"/>`
    + `</g></svg>`;
};

// a valid color of the company (#rgb or #rrggbb), or the default
export const iconColor = (color) => (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(color || "")) ? color : "#0B4279");

// puts the icon of the company color on the tab (the PNG and ICO links stay for old browsers)
// the public pages of the platform (the site, privacy, terms) keep the icon of the platform, not the color of a company
const PUBLIC_SITE = /^\/(site|privacidade|termos|exclusao-de-dados)(\/|$)/;
export const applyBrandIcon = (color) => {
  try {
    if (PUBLIC_SITE.test(window.location.pathname)) return;
    const href = `data:image/svg+xml,${encodeURIComponent(brandIconSvg(iconColor(color)))}`;
    let link = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      link.type = "image/svg+xml";
      document.head.appendChild(link);
    }
    link.href = href;
  } catch (e) { /* no document (tests) */ }
};
