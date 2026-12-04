import React from "react";

import { contactHref } from "../config";
import { Marquee, Rise, reduced, useAutoStep, useInView, useTilt } from "../motion";
import { InstagramBrand, MessengerBrand, TelegramBrand, WhatsAppBrand } from "../../../icons/brands";

// The opening: the title enters word by word, and on the side the "machine" of the service runs in a loop (the lead writes, the assistant
// answers, a consultant receives the conversation with the summary). The panel leans toward the mouse. Under it, the strip of channels.

// fibres of the background: curves drawn once, moved slowly by CSS
const Fibres = () => {
  const lines = Array.from({ length: 46 }, (_, i) => {
    const k = i / 45;
    const y = 260 + k * 300;
    return <path key={i} d={`M-100 ${y + 120} C 300 ${y - 260 + k * 60}, 800 ${y - 60 - k * 90}, 1500 ${y - 300 + k * 140}`} stroke={`rgba(${110 + Math.round(k * 40)},${231 - Math.round(k * 50)},${211 - Math.round(k * 20)},${0.12 + k * 0.26})`} strokeWidth={1 + k * 1.2} fill="none" />;
  });
  return <svg className="sl-fibres" viewBox="0 0 1400 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{lines}</svg>;
};

const CHANNELS = [
  [WhatsAppBrand, "WhatsApp"], [InstagramBrand, "Instagram"], [MessengerBrand, "Messenger"], [TelegramBrand, "Telegram"],
  [null, "CRM de matrículas"], [null, "Assistente virtual"], [null, "Fluxos e campanhas"], [null, "Tutoria e retenção"], [null, "Portal do aluno"], [null, "Estatísticas"],
];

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
  const tilt = useTilt(7);
  return (
    <div className="sl-mach-wrap" ref={ref}>
      <div className="sl-mach" {...tilt}>
        <div className="sl-mach-top">
          <span className="sl-mach-dots" aria-hidden="true"><i /><i /><i /></span>
          <b>Atendimento</b>
          <span className="sl-live"><i />exemplo ilustrativo</span>
        </div>
        <ol className="sl-mach-steps">
          {STAGES.map((s, i) => <li key={s} className={i === stage ? "on" : i < stage ? "done" : ""}><em>{i + 1}</em>{s}</li>)}
        </ol>
        <div className="sl-mach-chat" aria-live="off">
          {p >= 1 && <div className="sl-mm r">Oi, quero saber de Pedagogia</div>}
          {p === 2 && <div className="sl-mm l typing" aria-label="digitando"><i /><i /><i /></div>}
          {p >= 3 && <div className="sl-mm l">Olá! Sou a assistente virtual. Essa seria a sua primeira graduação?</div>}
          {p >= 4 && <div className="sl-mm r">Sim, e moro perto do polo</div>}
          {p >= 5 && <div className="sl-mm hand"><span className="sl-av" aria-hidden="true" />Consultor do polo recebeu a conversa com o resumo</div>}
        </div>
      </div>
    </div>
  );
};

const Hero = () => (
  <section id="inicio" className="sl-hero">
    <Fibres />
    <div className="sl-hero-in">
      <div className="sl-hero-copy">
        <span className="sl-pill sl-word" style={{ animationDelay: "40ms" }}><i />Atendimento e CRM para instituições de ensino</span>
        <Rise className="sl-h1" text="Todas as conversas dos seus futuros alunos, em um só lugar" hl={[7, 8, 9, 10]} />
        <p className="sl-lead sl-word" style={{ animationDelay: "700ms" }}>O Chat Acadêmico reúne WhatsApp, Instagram, Messenger e Telegram em uma única caixa de entrada, organiza o funil de matrículas e coloca uma assistente virtual para atender a qualquer hora, passando a conversa para o consultor certo.</p>
        <div className="sl-cta sl-word" style={{ animationDelay: "820ms" }}>
          <a href={contactHref()} className="st-btn p sl-shine">Solicitar demonstração</a>
          <a href="#como-funciona" className="st-btn sl-ghost">Ver como funciona</a>
        </div>
        <div className="sl-trust sl-word" style={{ animationDelay: "940ms" }}><span>API oficial do WhatsApp Business</span><span>Atendimento por polo e por equipe</span><span>Feito para a LGPD</span></div>
      </div>
      <Machine />
    </div>
    <Marquee items={CHANNELS} className="sl-marq-hero" render={([B, n]) => <>{B ? <B size={24} /> : null}{n}</>} />
  </section>
);

export default Hero;
