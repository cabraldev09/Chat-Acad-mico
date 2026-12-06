import axios from "axios";

import { getBackendUrl } from "../../config";

// What the public sales page sends to the API: the visit, the click on "Solicitar demonstração" and the demonstration form
// (backend controllers/SiteController.ts). Only numbers per day and origin are kept: no cookie, nothing that identifies the visitor. The
// origin (utm_source of the link) and "already counted" live in the tab's sessionStorage, which is gone when the tab is closed.
const client = () => axios.create({ baseURL: getBackendUrl(), timeout: 15000 });

export const sourceOf = () => {
  try {
    const q = new URLSearchParams(window.location.search).get("utm_source");
    if (q) sessionStorage.setItem("site_src", q);
    return q || sessionStorage.getItem("site_src") || "";
  } catch (e) {
    return "";
  }
};

export const hit = (event) => client().post("/site/hit", { event, source: sourceOf() }).catch(() => undefined);

// one visit per tab (a reload is not a new visit)
export const countVisit = () => {
  try {
    if (sessionStorage.getItem("site_seen")) return;
    sessionStorage.setItem("site_seen", "1");
  } catch (e) { /* private mode: count anyway */ }
  hit("visit");
};

export const sendDemo = (data) => client().post("/site/demo", { ...data, source: sourceOf() });
