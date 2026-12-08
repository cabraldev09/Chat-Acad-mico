import { useContext, useEffect, useState } from "react";

import { AuthContext } from "../context/Auth/AuthContext";
import { useCompany } from "../context/Company/CompanyContext";

// As telas novas (ESP-025) nascem atrás de uma chave por empresa, desligada por padrão: ui_v2_<tela>. Desligar a chave é a volta atrás,
// sem publicar nada (vale ao recarregar a tela e em até cerca de 1 minuto: a rota pública tem cache de 60 s e a empresa fica no navegador). A tela antiga continua no lugar e aparece idêntica com a chave desligada.
//
// De onde vem a chave: `company.uiV2` (a resposta pública da empresa, GET /company/public, só com booleanos):
//   { all: false, menu: false, boasvindas: false, caixa: false, conexoes: false, automacoes: false, config: false, boletos: false, dashboard: false, agentes: false, revenda: false, stats: false }       `all` liga todas as telas novas de uma vez
// Sem esse campo (servidor antigo, erro de rede) tudo fica DESLIGADO: na dúvida, a tela de sempre. Exceção: as telas que já viraram o
// padrão (ON_BY_DEFAULT, hoje automações, agentes, configurações e estatísticas) ficam LIGADAS sem a chave; só `false` explícito as desliga (a volta atrás).
//
// Pré-visualização só no navegador do administrador (o dono testa antes de ligar para a equipe): ui_v2_preview no localStorage,
// "all", "off" ou uma lista de telas separadas por vírgula ("menu,caixa"). Vale por cima da chave da empresa e só para o perfil admin.
export const UI_V2_SCREENS = ["menu", "boasvindas", "caixa", "conexoes", "automacoes", "config", "boletos", "dashboard", "agentes", "revenda", "stats"];
export const ON_BY_DEFAULT = ["automacoes", "agentes", "config", "stats"];
export const PREVIEW_KEY = "ui_v2_preview";
export const PREVIEW_EVENT = "ui-v2-preview";

export const readPreview = () => {
  try { return window.localStorage.getItem(PREVIEW_KEY) || ""; } catch (e) { return ""; }
};

// "all" liga tudo e "off" desliga tudo (para mim); uma lista liga TAMBÉM as telas citadas, sem desligar as que a empresa já ligou; vazio = sem pré-visualização
export const previewSays = (preview, screen) => {
  const v = String(preview || "").trim().toLowerCase();
  if (!v) return null;
  if (v === "all") return true;
  if (v === "off") return false;
  return v.split(",").map((x) => x.trim()).includes(screen) ? true : null;
};

// a regra inteira, sem React (testada à parte): a pré-visualização do administrador vence a chave da empresa
export const resolveUiV2 = ({ flags, screen, admin, preview }) => {
  if (!UI_V2_SCREENS.includes(screen)) return false;
  if (admin) {
    const p = previewSays(preview, screen);
    if (p !== null) return p;
  }
  if (!flags || typeof flags !== "object") return ON_BY_DEFAULT.includes(screen);
  if (ON_BY_DEFAULT.includes(screen) && flags[screen] !== false) return true;
  return flags[screen] === true || flags.all === true;
};

// "ver só para mim": liga ou desliga UMA tela na pré-visualização deste navegador ("all" = todas)
export const previewWith = (preview, screen, on, screens) => {
  const v = String(preview || "").trim().toLowerCase();
  if (screen === "all") return on ? "all" : "";
  const known = (screens || []).filter((x) => x !== "all");
  const list = v === "all" ? known : v === "off" ? [] : v.split(",").map((x) => x.trim()).filter(Boolean);
  const next = on ? [...new Set([...list, screen])] : list.filter((x) => x !== screen);
  return next.join(",");
};

export const setUiV2Preview = (value) => {
  try {
    if (value) window.localStorage.setItem(PREVIEW_KEY, value); else window.localStorage.removeItem(PREVIEW_KEY);
    window.dispatchEvent(new Event(PREVIEW_EVENT));
  } catch (e) { /* janela privada: sem pré-visualização */ }
};

// true quando a tela nova de `screen` ("menu", "boasvindas", "caixa" ou "automacoes"; uma chave nova entra com o PR da tela nova) deve aparecer para esta pessoa
const useUiV2 = (screen) => {
  const { company } = useCompany();
  const auth = useContext(AuthContext);
  const admin = !!(auth && auth.user && auth.user.profile === "admin");
  const [preview, setPreview] = useState(readPreview);
  useEffect(() => {
    const read = () => setPreview(readPreview());
    window.addEventListener(PREVIEW_EVENT, read);
    window.addEventListener("storage", read);
    return () => { window.removeEventListener(PREVIEW_EVENT, read); window.removeEventListener("storage", read); };
  }, []);
  return resolveUiV2({ flags: company && company.uiV2, screen, admin, preview });
};

// the preview of this browser, following the changes (the page "Telas novas")
export const useUiV2Preview = () => {
  const [preview, setPreview] = useState(readPreview);
  useEffect(() => {
    const read = () => setPreview(readPreview());
    window.addEventListener(PREVIEW_EVENT, read);
    return () => window.removeEventListener(PREVIEW_EVENT, read);
  }, []);
  return preview;
};

export default useUiV2;
