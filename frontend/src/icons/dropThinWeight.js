// Each Phosphor icon file (@phosphor-icons/react/dist/defs/<Name>.mjs) is a Map with the drawing in 6 weights, in this order:
// bold, duotone, fill, light, regular, thin. No screen draws "thin" (phosphor-shim.js turns it into "light"), so the build
// (vite.config.js) cuts that last entry: about a sixth less of the icons in the first download. A file in another shape is left as it is.
const dropThinWeight = (code) => code.replace(/,\s*\[\s*"thin",[\s\S]*?\]\s*(?=\]\);)/, "");

export default dropThinWeight;
