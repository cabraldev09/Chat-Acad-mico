import React, { useCallback, useEffect, useState } from "react";

import { Brand, Failure, Loading, css, http, safeColor, utmOf } from "./shared";

// The capture page of a polo (/p/<endereço>): name, WhatsApp, course of interest and the consent. The person becomes a lead of the polo
// with the origin "Página de captura" and the UTM of the visit; a consultant of the polo calls back. Nothing is kept in the browser.
const Capture = ({ match }) => {
  const slug = match.params.slug;
  const [data, setData] = useState(null);
  const [state, setState] = useState("loading");
  const [form, setForm] = useState({ name: "", phone: "", courseId: "", consent: false, website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    setState("loading");
    try {
      const { data: d } = await http.get(`/public/polo-pages/${encodeURIComponent(slug)}/captura`, { timeout: 15000 });
      if (!d || !d.polo) throw new Error("bad payload");
      setData(d);
      setState("ready");
      document.title = `${d.title} · ${d.polo.name}`;
    } catch (err) {
      setState(err.response && err.response.status === 404 ? "invalid" : "error");
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  const set = (key) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
  };

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = { ...form, courseId: data.fixedCourseId || (form.courseId ? Number(form.courseId) : undefined), ...utmOf(window.location.search) };
    try {
      const { data: r } = await http.post(`/public/polo-pages/${encodeURIComponent(slug)}/captura`, body, { timeout: 20000 });
      setDone(r.message || "Recebemos seus dados!");
    } catch (err) {
      setError((err.response && err.response.data && err.response.data.error) || "Não foi possível enviar agora. Tente de novo.");
    }
    setBusy(false);
  };

  if (state === "loading") return <Loading text="Carregando a página do polo…" />;
  if (state !== "ready") return <Failure invalid={state === "invalid"} onRetry={load} />;

  const color = safeColor(data.color);
  const fixed = data.fixedCourseId ? data.courses.find((c) => c.id === data.fixedCourseId) : null;
  return (
    <div className="pp-root"><style>{css}</style>
      <div className="pp-wrap">
        <Brand data={data} color={color} />
        <div className="pp-grid">
          <div>
            <h1 className="pp-h1">{data.title}</h1>
            <p className="pp-lead pp-muted">
              {data.intro || `Deixe seu nome e seu WhatsApp. Um consultor do ${data.polo.name} fala com você para tirar suas dúvidas, sem compromisso.`}
            </p>
            {data.polo.city && <p className="pp-muted" style={{ marginTop: 14, fontSize: 14 }}>{data.polo.city}{data.polo.state ? ` - ${data.polo.state}` : ""}</p>}
          </div>
          <div className="pp-card">
            {done ? (
              <div className="pp-ok" role="status"><b>Recebemos seus dados!</b><span className="pp-muted">{done}</span></div>
            ) : (
              <form onSubmit={send} noValidate>
                <h2>Quero receber contato</h2>
                <span className="pp-muted" style={{ fontSize: 14 }}>Um consultor do polo fala com você pelo WhatsApp.</span>
                <label className="pp-field">Nome<input className="pp-in" required autoComplete="name" maxLength={120} value={form.name} onChange={set("name")} /></label>
                <label className="pp-field">WhatsApp com DDD<input className="pp-in" required inputMode="tel" autoComplete="tel" placeholder="(69) 99999-0000" maxLength={20} value={form.phone} onChange={set("phone")} /></label>
                {fixed ? (
                  <div className="pp-field">Curso de interesse<div className="pp-fixed">{fixed.name}</div></div>
                ) : data.courses.length > 0 ? (
                  <label className="pp-field">Curso de interesse
                    <select className="pp-in" required value={form.courseId} onChange={set("courseId")}>
                      <option value="">Escolha o curso</option>
                      {data.courses.map((c) => <option key={c.id} value={c.id}>{c.modality ? `${c.name} (${c.modality})` : c.name}</option>)}
                    </select>
                  </label>
                ) : null}
                <input className="pp-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={form.website} onChange={set("website")} />
                <label className="pp-consent"><input type="checkbox" checked={form.consent} onChange={set("consent")} /> <span>{data.consent}</span></label>
                {error && <div className="pp-err" role="alert">{error}</div>}
                <button type="submit" className="pp-btn" style={{ background: color }} disabled={busy || !form.consent}>{busy ? "Enviando..." : "Quero ser contatado"}</button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Capture;
