import React from "react";
import axios from "axios";

import { getBackendUrl } from "../../config";
import { POLO_DEFAULT_COLOR, poloPageCss } from "../../theme/poloPages";

// The public pages of a polo (/p/<endereço> capture, /l/<endereço> links): no login, the brand of the university and the polo.
export const API = String(getBackendUrl() || "").replace(/\/+$/, "");
export const http = axios.create({ baseURL: API });
export const css = poloPageCss;

// a color the page may use on a white text (else the brand blue)
export const safeColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(String(c || "")) ? c : POLO_DEFAULT_COLOR);

// a light tone of the color (the background of the marks)
export const tint = (hex, alpha = 0.12) => {
  const c = safeColor(hex);
  const n = parseInt(c.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

// the variables of the brand, put on the root of the page
export const brandVars = (color) => ({ "--pp-c": safeColor(color), "--pp-cs": tint(color) });

// the origin of the visit, read from the address: the UTM fields and the click ids of the Meta and Google ads (each cut to 120)
export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"];
export const utmOf = (search) => {
  const q = new URLSearchParams(search || "");
  const out = {};
  UTM_KEYS.forEach((k) => { if (q.get(k)) out[k] = q.get(k).slice(0, 120); });
  return out;
};

// a number only goes up on the server (the browser sends it even while leaving the page); nothing about the person is sent
const beacon = (url) => {
  try {
    if (navigator.sendBeacon && navigator.sendBeacon(url)) return;
  } catch (e) { /* falls back below */ }
  try { fetch(url, { method: "POST", keepalive: true, mode: "no-cors" }).catch(() => undefined); } catch (e) { /* only a number */ }
};
export const countClick = (slug, id) => beacon(`${API}/public/polo-pages/${encodeURIComponent(slug)}/links/${id}/clique`);
export const countVisit = (slug) => beacon(`${API}/public/polo-pages/${encodeURIComponent(slug)}/visita`);

// the cover photo: an address of the API itself (never another site)
export const coverSrc = (url) => (typeof url === "string" && /^\/public\/polo-pages\/[a-z0-9-]+\/capa(\?v=[0-9a-f]+)?$/.test(url) ? `${API}${url}` : null);

// (69) 99999-1234 while the person types (10 digits: (69) 3222-1000)
export const maskPhone = (raw) => {
  const d = String(raw || "").replace(/\D/g, "").slice(0, 11);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  if (rest.length <= 4) return `(${ddd}) ${rest}`;
  const head = rest.length > 8 ? 5 : 4;
  return `(${ddd}) ${rest.slice(0, head)}-${rest.slice(head)}`;
};

// the WhatsApp of the polo (only the digits) as a link, with a first message that says where the person came from
export const waHref = (number, poloName) => {
  const digits = String(number || "").replace(/\D/g, "");
  if (digits.length < 12 || digits.length > 15) return null;
  const text = `Olá! Vim pela página do ${poloName || "polo"} e quero saber mais sobre os cursos.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
};

// the courses by modality ("ead" and "EAD" are one group); the courses without one last, in "Outros cursos"
export const groupCourses = (courses) => {
  const groups = [];
  (courses || []).forEach((c) => {
    const key = String(c.modality || "").trim().toLowerCase();
    const label = !key ? "Outros cursos" : key === "ead" ? "EAD" : key.charAt(0).toUpperCase() + key.slice(1);
    let g = groups.find((x) => x.modality === label);
    if (!g) { g = { modality: label, courses: [] }; groups.push(g); }
    g.courses.push(c);
  });
  return [...groups.filter((g) => g.modality !== "Outros cursos"), ...groups.filter((g) => g.modality === "Outros cursos")];
};

export const Loading = ({ text }) => (
  <div className="pp-root"><style>{css}</style>
    <main className="pp-wrap pp-state" role="status" aria-live="polite">
      <div className="pp-spinner" aria-hidden="true" />
      <p className="pp-lead pp-muted" style={{ margin: "0 auto" }}>{text}</p>
    </main>
  </div>
);

// 404: the page does not exist or was switched off; anything else: the connection failed (with "Tentar novamente")
export const Failure = ({ invalid, onRetry }) => (
  <div className="pp-root"><style>{css}</style>
    <main className="pp-wrap pp-state">
      <h1 className="pp-h1" style={{ fontSize: 30 }}>{invalid ? "Esta página não está disponível" : "Não conseguimos abrir agora"}</h1>
      <p className="pp-lead pp-muted" style={{ margin: "12px auto" }}>{invalid ? "Ela pode ter saído do ar. Confira o endereço ou fale com o polo." : "Confira sua internet e tente de novo em instantes."}</p>
      {!invalid && <button type="button" className="pp-retry" onClick={onRetry}>Tentar novamente</button>}
    </main>
  </div>
);

// the brand of the university on the hero: its logo on a white tag, else its name
export const Brand = ({ data }) => {
  if (!data.institution) return null;
  return (
    <span className="pp-logo">
      {data.institution.logo ? <img src={data.institution.logo} alt={data.institution.name} /> : <span className="pp-brand">{data.institution.name}</span>}
    </span>
  );
};

// "Porto Velho - RO"
export const placeOf = (polo) => (polo && polo.city ? `${polo.city}${polo.state ? ` - ${polo.state}` : ""}` : "");

// the map: the link the polo saved (https only), else a search of the address
export const mapHref = (data) => {
  if (data.mapsUrl && /^https:\/\//i.test(data.mapsUrl)) return data.mapsUrl;
  if (data.address) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${data.address} ${placeOf(data.polo)}`.trim())}`;
  return null;
};
