import React, { useCallback, useEffect, useState } from "react";

import { Failure, Loading, countClick, css, http, safeColor } from "./shared";

// The links page of a polo (/l/<endereço>), for the bio of the social networks: the WhatsApp of the polo, the capture page, the site of
// the university and other links. Each click only adds 1 to a counter of the link.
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
      document.title = `${d.polo.name} · Links`;
    } catch (err) {
      setState(err.response && err.response.status === 404 ? "invalid" : "error");
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  if (state === "loading") return <Loading text="Carregando os links do polo…" />;
  if (state !== "ready") return <Failure invalid={state === "invalid"} onRetry={load} />;

  const color = safeColor(data.color);
  const initials = data.polo.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <div className="pp-root"><style>{css}</style>
      <main className="pp-wrap pp-narrow pp-center">
        <div className="pp-avatar" style={data.institution && data.institution.logo ? undefined : { background: color, borderColor: color }} aria-hidden="true">
          {data.institution && data.institution.logo ? <img src={data.institution.logo} alt="" /> : initials}
        </div>
        <h1 className="pp-h1" style={{ fontSize: 28 }}>{data.title}</h1>
        <p className="pp-muted" style={{ margin: "6px 0 0", fontWeight: 600 }}>
          {data.institution ? `${data.institution.name} · ` : ""}{data.polo.name}
        </p>
        {data.intro && <p className="pp-lead pp-muted" style={{ margin: "12px auto 0", fontSize: 15.5 }}>{data.intro}</p>}
        {data.links.length === 0 ? (
          <p className="pp-muted" style={{ marginTop: 28 }}>Nenhum link por aqui ainda. Volte em breve.</p>
        ) : (
          <ul className="pp-links">
            {data.links.map((l, i) => {
              const external = l.kind !== "capture";
              return (
                <li key={l.id}>
                  <a
                    className={`pp-link ${i === 0 ? "pp-link-main" : ""}`}
                    style={i === 0 ? { background: color } : undefined}
                    href={l.href}
                    {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    onClick={() => countClick(slug, l.id)}
                  >
                    {l.label}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
};

export default Links;
