// The time zone of the company (Configurações → Empresa). Every "today", every day boundary and every date shown on a screen uses it, so a
// person in another state sees the days of the company. It comes with the company (context/Company) when the app opens; until then, and
// if the server cannot be reached, the zone of this computer.
const browserTz = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo"; } catch (e) { return "America/Sao_Paulo"; }
};
const valid = (tz) => {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; }
};

let current = null;
export const appTz = () => current || browserTz();
export const setAppTz = (tz) => { if (tz && valid(tz)) current = tz; };
