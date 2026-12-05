// The 3D glass sculptures of the site's identity. Each entry is the picture of one card: a 512x512 WebP with a transparent background,
// glass in #0b4279 with #0693e3 refraction, #7cc4ff edges and a small clear base (the style of the reference picture of the owner).
// While a picture is missing its entry stays null and GlassIcon (pages/Site/GlassIcon.js) draws the glass tile in CSS with the icon.
// To add one: put <nome>.webp in this folder and import it here, e.g. `import funil from "./funil.webp";` and `funil,` below.
const GLASS = {
  funil: null,
  canais: null,
  caixa: null,
  ia: null,
  crm: null,
  fluxos: null,
  tutoria: null,
  estatisticas: null,
  taxa: null,
  boletos: null,
  seguranca: null,
};

export default GLASS;
