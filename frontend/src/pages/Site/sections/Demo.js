import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { sendDemo } from "../track";
import { Arrow } from "../Shell";
import { SITE, contactHref, hasContact } from "../config";

// The demonstration form: the request goes to the administration's own list (Estatísticas → Site), never to the enrollment CRM. A hidden
// field catches robots; the agreement with the privacy policy is required (LGPD).
const ERRORS = {
  ERR_SITE_DEMO_NAME: "Informe o seu nome.",
  ERR_SITE_DEMO_INSTITUTION: "Informe o nome da instituição.",
  ERR_SITE_DEMO_PHONE: "Informe um WhatsApp com DDD.",
  ERR_SITE_DEMO_EMAIL: "Confira o e-mail.",
  ERR_SITE_DEMO_CONSENT: "Para enviar, aceite a Política de Privacidade.",
};
const EMPTY = { name: "", institution: "", phone: "", polos: "", consent: false, website: "" };
export const POLOS = ["1 polo", "2 a 5 polos", "6 a 10 polos", "Mais de 10 polos"];
// the short form (nome, WhatsApp, polo, quantos polos): the number of polos goes in the message field the API already keeps
export const demoBody = (v) => ({ name: v.name, institution: v.institution, phone: v.phone, consent: v.consent, website: v.website, message: v.polos ? `Quantos polos: ${v.polos}` : "" });

const Demo = () => {
  const [v, setV] = useState(EMPTY);
  const [state, setState] = useState("idle"); // idle | sending | sent
  const [error, setError] = useState("");
  const okRef = useRef(null);
  // on the phone the long form turns into a short message: bring the message into view and give it the focus, or the person lands on the FAQ
  useEffect(() => {
    const el = okRef.current;
    if (state !== "sent" || !el) return;
    const top = el.getBoundingClientRect().top;
    if ((top < 80 || top > window.innerHeight - 80) && el.scrollIntoView) el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
  }, [state]);
  const set = (k) => (e) => { const value = k === "consent" ? e.target.checked : e.target.value; setV((cur) => ({ ...cur, [k]: value })); };
  const submit = async (e) => {
    e.preventDefault();
    if (!v.consent) { setError(ERRORS.ERR_SITE_DEMO_CONSENT); return; }
    setError("");
    setState("sending");
    try {
      await sendDemo(demoBody(v));
      setState("sent");
    } catch (err) {
      const code = err?.response?.data?.error;
      setError(ERRORS[code] || (err?.response?.status === 429 ? "Muitos envios em pouco tempo. Tente de novo em alguns minutos." : "Não foi possível enviar agora. Tente de novo em instantes."));
      setState("idle");
    }
  };
  return (
    <section id="demonstracao" className="sl-demo lx-close dk">
      <div className="st-wrap sl-demo-g">
        <div className="sl-rv lx-close-copy">
          <p className="lx-eyebrow">Demonstração</p>
          <h2 className="lx-h2">Veja o atendimento do seu polo funcionando</h2>
          <p className="lx-sub">Deixe o contato e a equipe chama você no WhatsApp para marcar a demonstração com os seus cursos e os seus polos.</p>
          {hasContact && SITE.whatsapp ? <a href={contactHref()} className="lx-btn primary">Prefiro chamar no WhatsApp<Arrow /></a> : null}
        </div>
        <div className="sl-rv">
          {state === "sent" ? (
            <div className="sl-demo-ok" role="status" tabIndex={-1} ref={okRef}>
              <b>Recebemos o seu pedido.</b>
              <p>Vamos falar com você pelo WhatsApp informado.</p>
            </div>
          ) : (
            <form className="sl-form" onSubmit={submit} noValidate>
              <label>Seu nome<input name="name" value={v.name} onChange={set("name")} autoComplete="name" required maxLength={120} /></label>
              <label>WhatsApp com DDD<input name="phone" value={v.phone} onChange={set("phone")} autoComplete="tel" inputMode="tel" required maxLength={20} /></label>
              <label>Polo ou instituição<input name="institution" value={v.institution} onChange={set("institution")} autoComplete="organization" required maxLength={160} /></label>
              <label>Quantos polos<select name="polos" value={v.polos} onChange={set("polos")}><option value="">Escolha</option>{POLOS.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
              <div className="sl-hp" aria-hidden="true"><label>Site<input name="website" value={v.website} onChange={set("website")} tabIndex={-1} autoComplete="off" /></label></div>
              <label className="wide sl-check"><input name="consent" type="checkbox" checked={v.consent} onChange={set("consent")} /><span>Li e aceito a <Link to="/privacidade">Política de Privacidade</Link>. Os dados servem só para o contato sobre a demonstração.</span></label>
              {error ? <p className="wide sl-form-err" role="alert">{error}</p> : null}
              <button type="submit" className="wide lx-btn primary" disabled={state === "sending"}>{state === "sending" ? "Enviando..." : "Pedir demonstração"}</button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};

export default Demo;
