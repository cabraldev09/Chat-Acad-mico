import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { sendDemo } from "../track";

// Hiring and the demonstration in one place (no price on the page: it depends on the size of the operation). The demonstration form: the request goes to the administration's own list (Estatísticas → Site), never to the enrollment CRM. A hidden
// field catches robots; the agreement with the privacy policy is required (LGPD).
const ERRORS = {
  ERR_SITE_DEMO_NAME: "Informe o seu nome.",
  ERR_SITE_DEMO_INSTITUTION: "Informe o nome da instituição.",
  ERR_SITE_DEMO_PHONE: "Informe um WhatsApp com DDD.",
  ERR_SITE_DEMO_EMAIL: "Confira o e-mail.",
  ERR_SITE_DEMO_CONSENT: "Para enviar, aceite a Política de Privacidade.",
};
const EMPTY = { name: "", institution: "", phone: "", email: "", message: "", consent: false, website: "" };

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
      await sendDemo(v);
      setState("sent");
    } catch (err) {
      const code = err?.response?.data?.error;
      setError(ERRORS[code] || (err?.response?.status === 429 ? "Muitos envios em pouco tempo. Tente de novo em alguns minutos." : "Não foi possível enviar agora. Tente de novo em instantes."));
      setState("idle");
    }
  };
  return (
    <section id="demonstracao" className="sl-demo">
      <div className="st-wrap sl-demo-g">
        <div className="sl-rv">
          <span className="sl-eb left">Contratação e demonstração</span>
          <h2 className="sl-h2">Veja o sistema com os seus cursos e os seus polos</h2>
          <p className="sl-sub">Deixe o contato e a equipe chama você no WhatsApp para marcar a demonstração.</p>
          <ul className="sl-demo-pts">
            <li>Todos os recursos em qualquer tamanho de equipe</li>
            <li>O valor depende do número de atendentes e de canais</li>
            <li>Demonstração com os cursos e os polos da sua instituição</li>
            <li>Você vê funcionando antes de decidir</li>
          </ul>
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
              <label>Instituição<input name="institution" value={v.institution} onChange={set("institution")} autoComplete="organization" required maxLength={160} /></label>
              <label>WhatsApp com DDD<input name="phone" value={v.phone} onChange={set("phone")} autoComplete="tel" inputMode="tel" required maxLength={20} /></label>
              <label>E-mail (opcional)<input name="email" type="email" value={v.email} onChange={set("email")} autoComplete="email" maxLength={160} /></label>
              <label className="wide">Quantos atendentes e quais canais você usa? (opcional)<textarea name="message" value={v.message} onChange={set("message")} rows={3} maxLength={600} /></label>
              <div className="sl-hp" aria-hidden="true"><label>Site<input name="website" value={v.website} onChange={set("website")} tabIndex={-1} autoComplete="off" /></label></div>
              <label className="wide sl-check"><input name="consent" type="checkbox" checked={v.consent} onChange={set("consent")} /><span>Li e aceito a <Link to="/privacidade">Política de Privacidade</Link>. Os dados servem só para o contato sobre a demonstração.</span></label>
              {error ? <p className="wide sl-form-err" role="alert">{error}</p> : null}
              <button type="submit" className="wide st-btn p sl-shine" disabled={state === "sending"}>{state === "sending" ? "Enviando..." : "Pedir demonstração"}</button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};

export default Demo;
