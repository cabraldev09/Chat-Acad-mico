import React from "react";
import axios from "axios";

import { getBackendUrl } from "../../config";

// The public pages of a polo (/p/<endereço> capture, /l/<endereço> links): no login, the brand of the university and the polo.
export const API = String(getBackendUrl() || "").replace(/\/+$/, "");
export const http = axios.create({ baseURL: API });

// a color the page may use on a white text (else the brand blue)
export const safeColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(String(c || "")) ? c : "#0B4279");

// the origin of the visit, read from the address (only the three UTM fields)
export const utmOf = (search) => {
  const q = new URLSearchParams(search || "");
  const out = {};
  ["utm_source", "utm_medium", "utm_campaign"].forEach((k) => { if (q.get(k)) out[k] = q.get(k).slice(0, 120); });
  return out;
};

// a click of a link: only a counter goes up on the server (the browser sends it even while leaving the page)
export const countClick = (slug, id) => {
  const url = `${API}/public/polo-pages/${encodeURIComponent(slug)}/links/${id}/clique`;
  try {
    if (navigator.sendBeacon && navigator.sendBeacon(url)) return;
  } catch (e) { /* falls back below */ }
  try { fetch(url, { method: "POST", keepalive: true, mode: "no-cors" }).catch(() => undefined); } catch (e) { /* the click is only a number */ }
};

export const css = `
.pp-root{min-height:100vh;background:#f5f8fc;color:#0b1a2e;font-family:"Geist",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden}
@media (prefers-color-scheme: dark){.pp-root{background:#08111e;color:#eaf1fb}.pp-card,.pp-link:not(.pp-link-main){background:#0f1b2d!important;border-color:#1b2b44!important;color:#eaf1fb!important}.pp-in{background:#08111e!important;color:#eaf1fb!important;border-color:#1b2b44!important}.pp-muted{color:#93a6bf!important}}
.pp-wrap{width:min(960px,100% - 32px);margin:0 auto;padding:28px 0 48px}
.pp-narrow{width:min(520px,100% - 32px)}
.pp-top{display:flex;align-items:center;gap:12px;margin-bottom:24px;min-width:0;flex-wrap:wrap}
.pp-top img{height:34px;max-width:180px;object-fit:contain}
.pp-brand{font-size:18px;font-weight:700;letter-spacing:-.01em}
.pp-polo{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;border-radius:999px;padding:5px 12px;background:rgba(6,147,227,.1)}
.pp-grid{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:28px;align-items:start}
@media(max-width:820px){.pp-grid{grid-template-columns:minmax(0,1fr)}}
.pp-h1{font-size:clamp(30px,6vw,50px);line-height:1.05;letter-spacing:-.035em;font-weight:700;margin:6px 0 0;overflow-wrap:anywhere}
.pp-lead{font-size:17px;line-height:1.55;margin:14px 0 0;max-width:520px;white-space:pre-line;overflow-wrap:anywhere}
.pp-muted{color:#5d6f86}
.pp-card{background:#fff;border:1px solid #e1e8f1;border-radius:22px;padding:24px;box-shadow:0 18px 40px -26px rgba(11,66,121,.45);min-width:0}
.pp-card h2{margin:0 0 4px;font-size:22px;letter-spacing:-.02em}
.pp-field{display:grid;gap:6px;font-size:13.5px;font-weight:600;margin-top:14px;min-width:0}
.pp-in{border:1px solid #d6dfeb;border-radius:12px;padding:12px;font:inherit;font-weight:400;background:#fff;color:inherit;min-width:0;width:100%;box-sizing:border-box;min-height:48px}
.pp-in:focus-visible{outline:2px solid #0693e3;outline-offset:1px}
.pp-fixed{border:1px solid #d6dfeb;border-radius:12px;padding:12px;font-weight:600}
.pp-btn{margin-top:18px;width:100%;border:0;border-radius:14px;padding:14px;min-height:50px;font:inherit;font-weight:700;font-size:16px;color:#fff;cursor:pointer}
.pp-btn:disabled{opacity:.6;cursor:default}
.pp-btn:focus-visible{outline:3px solid #0693e3;outline-offset:2px}
.pp-consent{display:flex;gap:10px;font-size:13px;line-height:1.45;margin-top:14px;align-items:flex-start}
.pp-consent input{margin-top:3px;flex:none}
.pp-err{margin-top:12px;background:rgba(220,38,38,.12);color:#dc2626;border-radius:12px;padding:10px 12px;font-size:14px}
.pp-state{text-align:center;padding:80px 0 24px}
.pp-spinner{width:28px;height:28px;margin:0 auto 14px;border:3px solid #d6dfeb;border-top-color:#0693e3;border-radius:50%;animation:pp-spin .8s linear infinite}
@keyframes pp-spin{to{transform:rotate(360deg)}}
.pp-retry{margin-top:10px;border:0;border-radius:12px;padding:12px 18px;font:inherit;font-weight:700;color:#fff;background:#0b4279;cursor:pointer}
.pp-retry:focus-visible{outline:3px solid #0693e3;outline-offset:2px}
.pp-ok{text-align:center;padding:24px 8px}.pp-ok b{display:block;font-size:22px;margin-bottom:8px}
.pp-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.pp-avatar{width:84px;height:84px;border-radius:50%;margin:8px auto 14px;display:grid;place-items:center;color:#fff;font-weight:700;font-size:28px;overflow:hidden;background:#fff;border:1px solid #e1e8f1}
.pp-avatar img{width:72%;height:72%;object-fit:contain}
.pp-center{text-align:center}
.pp-links{display:grid;gap:12px;margin-top:24px;list-style:none;padding:0}
.pp-link{display:flex;align-items:center;justify-content:center;gap:10px;min-height:56px;padding:12px 18px;border-radius:16px;background:#fff;border:1px solid #e1e8f1;color:#0b1a2e;text-decoration:none;font-weight:700;font-size:16px;text-align:center;overflow-wrap:anywhere;box-shadow:0 10px 24px -20px rgba(11,66,121,.5);transition:transform .12s ease}
.pp-link:hover{transform:translateY(-1px)}
.pp-link:focus-visible{outline:3px solid #0693e3;outline-offset:2px}
.pp-link-main{color:#fff!important;border-color:transparent!important}
.pp-foot{margin-top:32px;font-size:12.5px;text-align:center}
`;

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

export const Brand = ({ data, color }) => (
  <div className="pp-top">
    {data.institution && data.institution.logo
      ? <img src={data.institution.logo} alt={data.institution.name} />
      : data.institution ? <span className="pp-brand" style={{ color }}>{data.institution.name}</span> : null}
    <span className="pp-polo" style={{ color }}>{data.polo.name}</span>
  </div>
);
