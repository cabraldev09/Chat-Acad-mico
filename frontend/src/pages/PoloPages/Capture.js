import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Clock, Map as MapIcon, MapPin, MessageCircle, Plus } from "lucide-react";

import {
  Brand, Failure, Loading, brandVars, countVisit, coverSrc, css, groupCourses, http, mapHref, maskPhone, placeOf, utmOf, waHref,
} from "./shared";

// The capture page of a polo (/p/<endereço>): the photo and the brand of the polo, its highlights, the courses by modality, how the contact
// works, where the polo is, the questions and the form (name, WhatsApp, course and the consent). The person becomes a lead of the polo with
// the origin "Página de captura" and the UTM of the visit; a consultant of the polo calls back. Nothing is kept in the browser.
// CaptureView draws the page from the data it gets (the editor shows the draft with it, `preview`: no fixed buttons, nothing is sent).

const STEPS = [
  { title: "Deixe seu nome e WhatsApp", text: "Leva menos de um minuto, aqui nesta página." },
  { title: "Um consultor do polo chama você", text: "Pelo WhatsApp, para entender o que você procura." },
  { title: "Tire suas dúvidas e decida", text: "Cursos, formas de ingresso e documentos, com calma e sem compromisso." },
];

const reducedMotion = () => {
  try { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
};

// the description of the page for the search engines and the previews of the links (restored when the page closes)
const useMetaDescription = (text, on) => {
  useEffect(() => {
    if (!on || !text) return undefined;
    let tag = document.querySelector('meta[name="description"]');
    const created = !tag;
    if (!tag) {
      tag = document.createElement("meta");
      tag.setAttribute("name", "description");
      document.head.appendChild(tag);
    }
    const before = tag.getAttribute("content");
    tag.setAttribute("content", text.slice(0, 160));
    return () => {
      if (created) tag.remove();
      else tag.setAttribute("content", before || "");
    };
  }, [text, on]);
};

export const CaptureView = ({ data, slug, preview = false }) => {
  const [form, setForm] = useState({ name: "", phone: "", courseId: "", consent: false, website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [formSeen, setFormSeen] = useState(false);
  const formRef = useRef(null);
  const nameRef = useRef(null);

  const intro = data.intro || `Deixe seu nome e seu WhatsApp. Um consultor do ${data.polo.name} fala com você para tirar suas dúvidas, sem compromisso.`;
  useMetaDescription(`${data.title}. ${intro}`.replace(/\s+/g, " "), !preview);

  // the bar of the phone hides while the form is on the screen
  useEffect(() => {
    if (preview || typeof window.IntersectionObserver !== "function" || !formRef.current) return undefined;
    const io = new window.IntersectionObserver((entries) => setFormSeen(entries.some((e) => e.isIntersecting)), { threshold: 0.15 });
    io.observe(formRef.current);
    return () => io.disconnect();
  }, [preview]);

  const set = (key) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : key === "phone" ? maskPhone(e.target.value) : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
  };

  const goToForm = () => {
    const box = formRef.current;
    if (!box) return;
    if (box.scrollIntoView) box.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    if (nameRef.current) {
      try { nameRef.current.focus({ preventScroll: true }); } catch (e) { nameRef.current.focus(); }
    }
  };

  const pick = (id) => {
    setForm((f) => ({ ...f, courseId: String(id) }));
    goToForm();
  };

  const send = async (e) => {
    e.preventDefault();
    if (preview) return;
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

  const courses = data.courses || [];
  const groups = Array.isArray(data.courseGroups) && data.courseGroups.length ? data.courseGroups : groupCourses(courses);
  const fixed = data.fixedCourseId ? courses.find((c) => c.id === data.fixedCourseId) : null;
  const highlights = (data.highlights || []).filter(Boolean);
  const faq = (data.faq || []).filter((x) => x && x.q && x.a);
  const wa = waHref(data.whatsapp, data.polo.name);
  const cover = data.coverPreview || coverSrc(data.coverUrl);
  const where = placeOf(data.polo);
  const map = mapHref(data);
  const hasPlace = !!(data.address || data.hours || map);
  const barOn = !preview && !formSeen && !done;

  return (
    <div className={`pp-root${preview ? " pp-preview" : ""}${barOn ? " pp-bar-on" : ""}`} style={brandVars(data.color)}>
      <style>{css}</style>
      <div className="pp-page">
        <header className="pp-hero">
          {cover ? <><img className="pp-hero-img" src={cover} alt="" /><div className="pp-hero-scrim" /></> : <div className="pp-hero-band" />}
          <div className="pp-hero-in">
            <div className="pp-top">
              <Brand data={data} />
              <span className="pp-badge"><MapPin size={15} aria-hidden="true" />{data.polo.name}{where ? `, ${where}` : ""}</span>
            </div>
            <div className="pp-hero-text">
              <h1 className="pp-h1">{data.title}</h1>
              <p className="pp-lead">{intro}</p>
            </div>
          </div>
        </header>

        {/* a div with the role (not <main>): the screens of the system clip every <main> sideways, and the form here goes over the photo */}
        <div className="pp-wrap pp-body" role="main">
          {highlights.length > 0 && (
            <section className="pp-sec" aria-labelledby="pp-high">
              <h2 id="pp-high">Por que estudar no {data.polo.name}</h2>
              <ul className="pp-high">
                {highlights.map((h, i) => <li key={i}><span className="pp-tick" aria-hidden="true"><Check size={16} strokeWidth={3} /></span>{h}</li>)}
              </ul>
            </section>
          )}

          {courses.length > 0 && (
            <section className="pp-sec" aria-labelledby="pp-courses">
              <h2 id="pp-courses">{fixed ? "Curso desta página" : "Cursos no polo"}</h2>
              {!fixed && <p className="pp-muted" style={{ margin: "-6px 0 14px", fontSize: 15 }}>Toque no curso que te interessa para escolher no formulário.</p>}
              {groups.map((g) => (
                <div key={g.modality} className="pp-group">
                  <h3>{g.modality}</h3>
                  <div className="pp-chips">
                    {g.courses.map((c) => (fixed
                      ? <span key={c.id} className="pp-chip" aria-pressed="true">{c.name}</span>
                      : (
                        <button key={c.id} type="button" className="pp-chip" aria-pressed={String(form.courseId) === String(c.id)} onClick={() => pick(c.id)}>
                          {c.name}
                        </button>
                      )))}
                  </div>
                </div>
              ))}
            </section>
          )}

          <div className="pp-formcol">
            <div className="pp-card" ref={formRef} id="pp-form">
              {done ? (
                <div className="pp-ok" role="status">
                  <div className="pp-ok-mark" aria-hidden="true"><Check size={26} strokeWidth={3} /></div>
                  <b>Recebemos seus dados!</b>
                  <span className="pp-muted">{done}</span>
                  {wa && (
                    <a className="pp-btn pp-btn-wa" href={wa} target="_blank" rel="noopener noreferrer">
                      <MessageCircle size={18} aria-hidden="true" />Falar agora no WhatsApp
                    </a>
                  )}
                </div>
              ) : (
                <form onSubmit={send} noValidate>
                  <h2>Quero receber contato</h2>
                  <span className="pp-muted" style={{ fontSize: 14 }}>Um consultor do polo fala com você pelo WhatsApp.</span>
                  <label className="pp-field">Nome<input ref={nameRef} className="pp-in" required autoComplete="name" maxLength={120} value={form.name} onChange={set("name")} /></label>
                  <label className="pp-field">WhatsApp com DDD<input className="pp-in" required type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(69) 99999-0000" maxLength={16} value={form.phone} onChange={set("phone")} /></label>
                  {fixed ? (
                    <div className="pp-field">Curso de interesse<div className="pp-fixed">{fixed.name}</div></div>
                  ) : courses.length > 0 ? (
                    <label className="pp-field">Curso de interesse
                      <select className="pp-in" required value={form.courseId} onChange={set("courseId")}>
                        <option value="">Escolha o curso</option>
                        {groups.map((g) => (
                          <optgroup key={g.modality} label={g.modality}>
                            {g.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </optgroup>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <input className="pp-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={form.website} onChange={set("website")} />
                  <label className="pp-consent"><input type="checkbox" checked={form.consent} onChange={set("consent")} /> <span>{data.consent}</span></label>
                  {error && <div className="pp-err" role="alert">{error}</div>}
                  <button type="submit" className="pp-btn" disabled={busy || !form.consent}>{busy ? "Enviando..." : "Quero ser contatado"}</button>
                </form>
              )}
            </div>
          </div>

          <section className="pp-sec pp-sec-late" aria-labelledby="pp-how">
            <h2 id="pp-how">Como funciona</h2>
            <ol className="pp-steps">
              {STEPS.map((s) => <li key={s.title}><div><b>{s.title}</b><span>{s.text}</span></div></li>)}
            </ol>
          </section>

          {hasPlace && (
            <section className="pp-sec pp-sec-late" aria-labelledby="pp-place">
              <h2 id="pp-place">Onde fica o polo</h2>
              <div className="pp-place">
                {data.address && <p><MapPin size={18} aria-hidden="true" /><span>{data.address}{where ? `, ${where}` : ""}</span></p>}
                {data.hours && <p><Clock size={18} aria-hidden="true" /><span>{data.hours}</span></p>}
                {map && <a className="pp-out" href={map} target="_blank" rel="noopener noreferrer"><MapIcon size={17} aria-hidden="true" />Ver no mapa</a>}
              </div>
            </section>
          )}

          {faq.length > 0 && (
            <section className="pp-sec pp-sec-late" aria-labelledby="pp-faq">
              <h2 id="pp-faq">Perguntas frequentes</h2>
              <div className="pp-faq">
                {faq.map((x, i) => (
                  <details key={i} className="pp-q">
                    <summary>{x.q}<Plus size={18} aria-hidden="true" /></summary>
                    <div>{x.a}</div>
                  </details>
                ))}
              </div>
            </section>
          )}

          <footer className="pp-sec pp-sec-late pp-foot pp-muted">
            {data.institution ? `${data.institution.name}, ${data.polo.name}` : data.polo.name}
          </footer>
        </div>
      </div>

      {!preview && wa && (
        <a className="pp-fab" href={wa} target="_blank" rel="noopener noreferrer" aria-label="Falar com o polo no WhatsApp" title="Falar com o polo no WhatsApp">
          <MessageCircle size={28} aria-hidden="true" />
        </a>
      )}
      {!preview && (
        <div className="pp-bar" aria-hidden={!barOn}>
          <button type="button" className="pp-btn" tabIndex={barOn ? 0 : -1} onClick={goToForm}>Quero ser contatado</button>
          {wa && (
            <a className="pp-bar-wa" href={wa} target="_blank" rel="noopener noreferrer" tabIndex={barOn ? 0 : -1} aria-label="Falar com o polo no WhatsApp">
              <MessageCircle size={22} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};

const Capture = ({ match }) => {
  const slug = match.params.slug;
  const [data, setData] = useState(null);
  const [state, setState] = useState("loading");
  const counted = useRef(false);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const { data: d } = await http.get(`/public/polo-pages/${encodeURIComponent(slug)}/captura`, { timeout: 15000 });
      if (!d || !d.polo) throw new Error("bad payload");
      setData(d);
      setState("ready");
      document.title = `${d.title} - ${d.polo.name}`;
      // one visit per opening of the page (only a number on the server)
      if (!counted.current) {
        counted.current = true;
        countVisit(slug);
      }
    } catch (err) {
      setState(err.response && err.response.status === 404 ? "invalid" : "error");
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  if (state === "loading") return <Loading text="Carregando a página do polo…" />;
  if (state !== "ready") return <Failure invalid={state === "invalid"} onRetry={load} />;
  return <CaptureView data={data} slug={slug} />;
};

export default Capture;
