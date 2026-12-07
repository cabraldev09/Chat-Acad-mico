import React, { useCallback, useEffect, useState } from "react";
import { Clock, Globe, Link2, Map as MapIcon, MapPin, MessageCircle, UserPlus } from "lucide-react";

import { Failure, Loading, brandVars, countClick, coverSrc, css, http, mapHref, placeOf } from "./shared";

// The links page of a polo (/l/<endereço>), for the bio of the social networks: the WhatsApp of the polo, the capture page, the site of
// the university and other links, with the photo of the polo and where it is. Each click only adds 1 to a counter of the link.
const ICONS = { whatsapp: MessageCircle, capture: UserPlus, site: Globe, custom: Link2 };

export const LinksView = ({ data, slug, preview = false }) => {
  const initials = data.polo.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const cover = data.coverPreview || coverSrc(data.coverUrl);
  const logo = data.institution && data.institution.logo;
  const where = placeOf(data.polo);
  const map = mapHref(data);
  return (
    <div className={`pp-root${preview ? " pp-preview" : ""}`} style={brandVars(data.color)}>
      <style>{css}</style>
      <div className="pp-page">
        <div className="pp-lcover" aria-hidden="true">{cover ? <img src={cover} alt="" /> : <div className="pp-hero-band" />}</div>
        {/* a div with the role (not <main>): the screens of the system clip every <main>, and the avatar goes over the photo */}
        <div className="pp-wrap pp-narrow pp-center" style={{ paddingTop: 0 }} role="main">
          <div className="pp-avatar" style={logo ? undefined : { background: "var(--pp-c)" }} aria-hidden="true">
            {logo ? <img src={logo} alt="" /> : initials}
          </div>
          <h1 className="pp-h1" style={{ fontSize: 28 }}>{data.title}</h1>
          <p className="pp-muted" style={{ margin: "6px 0 0", fontWeight: 600 }}>
            {data.institution ? `${data.institution.name}, ` : ""}{data.polo.name}{where ? ` (${where})` : ""}
          </p>
          {data.intro && <p className="pp-lead pp-muted" style={{ margin: "12px auto 0", fontSize: 15.5 }}>{data.intro}</p>}
          {data.links.length === 0 ? (
            <p className="pp-muted" style={{ marginTop: 28 }}>Os links deste polo ainda não foram publicados.</p>
          ) : (
            <ul className="pp-links">
              {data.links.map((l, i) => {
                const external = l.kind !== "capture";
                const Icon = ICONS[l.kind] || Link2;
                return (
                  <li key={l.id}>
                    <a
                      className={`pp-link ${i === 0 ? "pp-link-main" : ""}`}
                      href={l.href}
                      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      onClick={preview ? (e) => e.preventDefault() : () => countClick(slug, l.id)}
                    >
                      <Icon size={20} aria-hidden="true" />
                      <span>{l.label}</span>
                      <span aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
          {(data.address || data.hours) && (
            <div className="pp-lplace pp-place">
              {data.address && <p><MapPin size={18} aria-hidden="true" /><span>{data.address}{where ? `, ${where}` : ""}</span></p>}
              {data.hours && <p><Clock size={18} aria-hidden="true" /><span>{data.hours}</span></p>}
              {map && <a className="pp-out" href={map} target="_blank" rel="noopener noreferrer"><MapIcon size={17} aria-hidden="true" />Ver no mapa</a>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const Links = ({ match }) => {
  const slug = match.params.slug;
  const [data, setData] = useState(null);
  const [state, setState] = useState("loading");

  const load = useCallback(async () => {
    setState("loading");
    try {
      const { data: d } = await http.get(`/public/polo-pages/${encodeURIComponent(slug)}/links`, { timeout: 15000 });
      if (!d || !d.polo || !Array.isArray(d.links)) throw new Error("bad payload");
      // only addresses of the web, of the WhatsApp and the capture page of the site (never "javascript:" or similar)
      setData({ ...d, links: d.links.filter((l) => /^(https?:\/\/|\/p\/)/i.test(String(l.href || ""))) });
      setState("ready");
      document.title = `${d.polo.name} - Links`;
    } catch (err) {
      setState(err.response && err.response.status === 404 ? "invalid" : "error");
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  if (state === "loading") return <Loading text="Carregando os links do polo…" />;
  if (state !== "ready") return <Failure invalid={state === "invalid"} onRetry={load} />;
  return <LinksView data={data} slug={slug} />;
};

export default Links;
