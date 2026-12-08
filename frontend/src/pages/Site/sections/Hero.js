import React from "react";
import { ShieldCheck } from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { reduced, useAutoStep, useInView } from "../motion";
import MetaLogo from "../../../components/MetaLogo";
import { InstagramBrand, MessengerBrand, TelegramBrand, WhatsAppBrand } from "../../../icons/brands";

// The service running in a loop, beside the promise of the opening: the lead writes, the assistant answers, the consultant receives the
// conversation with the summary. It runs only on screen and shows the last frame for reduced motion.

// phases of the scene: 0 empty, 1 the lead writes, 2 the assistant types, 3 answers, 4 the lead answers, 5 handed to the team, 6 pause
const PHASES = [900, 1300, 1400, 1700, 1500, 1600, 2600];
const LAST = PHASES.length - 1;
const STAGES = ["O lead chama", "A assistente responde", "O consultor recebe"];
const stageOf = (p) => (p >= 5 ? 2 : p >= 2 ? 1 : p >= 1 ? 0 : -1);

const Machine = () => {
  const [ref, inView] = useInView(0.2);
  const [step] = useAutoStep(PHASES.length, PHASES, inView);
  const p = reduced() ? LAST : step;
  const stage = stageOf(p);
  return (
    <div className="sl-hv" ref={ref} aria-hidden="true">
      <div className="sl-mach">
        <div className="sl-mach-top"><b>Atendimento</b><span className="sl-live"><i />exemplo ilustrativo</span></div>
        <ol className="sl-mach-steps">
          {STAGES.map((s, i) => <li key={s} className={i === stage ? "on" : i < stage ? "done" : ""}><em>{i + 1}</em>{s}</li>)}
        </ol>
        <div className="sl-mach-chat">
          {p >= 1 && <div className="sl-mm r">Oi, quero saber de Pedagogia</div>}
          {p === 2 && <div className="sl-mm l typing"><i /><i /><i /></div>}
          {p >= 3 && <div className="sl-mm l">Olá! Sou a assistente virtual. Essa seria a sua primeira graduação?</div>}
          {p >= 4 && <div className="sl-mm r">Sim, e moro perto do polo</div>}
          {p >= 5 && <div className="sl-mm hand"><span className="sl-av" />Consultor do polo recebeu a conversa com o resumo</div>}
        </div>
        <p className="sl-mach-cap">Atenda seus futuros alunos a qualquer hora</p>
      </div>
    </div>
  );
};

const CHANNEL_LOGOS = [[WhatsAppBrand, "WhatsApp"], [InstagramBrand, "Instagram"], [MessengerBrand, "Messenger"], [TelegramBrand, "Telegram"]];

// The opening: one promise, one main call (the demonstration, on WhatsApp) and a second one (the plans); on the right the service running.
const Hero = () => (
  <section id="inicio" className="lx-hero dk">
    <div className="st-wrap lx-hero-in">
      <div className="lx-hero-copy">
        <p className="lx-eyebrow sl-word" style={{ animationDelay: "40ms" }}>Plataforma Ingressa para polos de EAD e semipresencial</p>
        <h1 className="lx-h1 sl-word" style={{ animationDelay: "120ms" }}>Seu polo atende e matricula pelo WhatsApp, a qualquer hora.</h1>
        <p className="lx-lead sl-word" style={{ animationDelay: "200ms" }}>A assistente virtual responde na hora, qualifica o futuro aluno e entrega a conversa ao consultor com o resumo. O consultor envia a grade, a proposta de bolsa e a taxa de matrícula com Pix sem sair do atendimento.</p>
        <div className="lx-cta sl-word" style={{ animationDelay: "280ms" }}>
          <a href={contactHref()} className="lx-btn primary">Solicitar demonstração<Arrow /></a>
          <a href="#planos" className="lx-btn ghost">Ver planos e valores</a>
        </div>
        <div className="lx-hero-foot sl-word" style={{ animationDelay: "360ms" }}>
          <ul className="lx-chan" aria-label="Canais atendidos">
            {CHANNEL_LOGOS.map(([I, n]) => <li key={n}><I size={18} aria-hidden="true" /><span>{n}</span></li>)}
          </ul>
          <p className="lx-meta"><ShieldCheck size={16} aria-hidden="true" />Integração oficial com as APIs da<MetaLogo height={12} tone="white" /></p>
        </div>
      </div>
      <Machine />
    </div>
  </section>
);

export default Hero;
