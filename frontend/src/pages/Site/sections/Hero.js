import React from "react";
import { BadgeCheck, BookOpen, Briefcase, CalendarDays, GraduationCap, Headphones, ShieldCheck } from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { Rise, reduced, useAutoStep, useInView, useTilt } from "../motion";
import MetaLogo from "../../../components/MetaLogo";
import { WhatsAppBrand } from "../../../icons/brands";
import { WhatsApp3D, Instagram3D, Facebook3D } from "../../../icons/channels3d";
import Seal from "../Seal";

// The opening: on the left the title (it rises word by word and the channel at the end changes by itself), the call and who it is made for;
// on the right the service running in a loop (the lead writes, the assistant answers, the consultant receives the conversation with the
// summary) inside a card that leans toward the mouse, with the channels floating around it.

const CHANNELS = ["WhatsApp", "Instagram", "Messenger", "Telegram"];

// the word at the end of the title: the one on screen rises out while the next comes in from below
const Rotator = () => {
  const [ref, inView] = useInView(0.2);
  const [i] = useAutoStep(CHANNELS.length, 2600, inView);
  return (
    <span className="sl-rot" ref={ref} aria-hidden="true">
      {CHANNELS.map((w, k) => <span key={w} className={`sl-rot-w ${k === i ? "on" : k === (i + CHANNELS.length - 1) % CHANNELS.length ? "out" : ""}`}>{w}</span>)}
    </span>
  );
};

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
  const tilt = useTilt(6);
  return (
    <div className="sl-hv" ref={ref} aria-hidden="true">
      <span className="sl-float f1"><WhatsApp3D size={64} /></span>
      <span className="sl-float f2"><Instagram3D size={64} /></span>
      <span className="sl-float f3"><Facebook3D size={56} /></span>
      <div className="sl-mach" {...tilt}>
        <span className="sl-hero-seal"><Seal text="Atendimento · Funil · Matrícula" icon={BadgeCheck} size={112} /></span>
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

const ROLES = [Headphones, GraduationCap, Briefcase, BookOpen, ShieldCheck];

const Hero = () => (
  <section id="inicio" className="sl-hero sl-dots">
    <div className="st-wrap sl-hero-in">
      <div className="sl-hero-copy">
        <a href="#diferenciais" className="sl-hpill sl-word" style={{ animationDelay: "40ms" }}>
          <span className="sl-hpill-tag">Proposta</span>
          <span>Proposta de bolsa com a previsão até o fim do curso</span>
          <Arrow />
        </a>
        <span className="sl-eb left sl-word" style={{ animationDelay: "90ms" }}>Plataforma Ingressa para polos de EAD e semipresencial</span>
        <h1 className="sl-h1">
          <Rise as={React.Fragment} text="Atendimento e matrículas do seu polo pelo" />
          <span className="sl-sr">WhatsApp, Instagram, Messenger e Telegram</span>
          <Rotator />
        </h1>
        <p className="sl-lead sl-word" style={{ animationDelay: "560ms" }}>A plataforma do mantenedor de polo: atenda seus futuros alunos <strong>24 horas por dia</strong> no WhatsApp, Instagram, Messenger e Telegram, acompanhe o funil de matrículas e as metas do polo e entregue cada conversa ao consultor certo, com o resumo do que já foi dito.</p>
        <div className="sl-hero-cta sl-word" style={{ animationDelay: "660ms" }}>
          <a href={contactHref()} className="st-btn p">Solicitar demonstração<Arrow /></a>
          <span className="sl-hero-note"><CalendarDays size={18} aria-hidden="true" /><strong>Demonstração com os cursos e os polos da sua instituição.</strong></span>
        </div>
        <div className="sl-roles sl-word" style={{ animationDelay: "760ms" }}>
          <span className="sl-roles-stack" aria-hidden="true">{ROLES.map((I, k) => <span key={k}><I size={18} /></span>)}</span>
          <p>Feito para o mantenedor de polo e a sua equipe de captação, tutoria e coordenação</p>
        </div>
        <p className="sl-meta-badge sl-word" style={{ animationDelay: "840ms" }}><WhatsAppBrand size={22} /><span>Integração oficial com as APIs da <MetaLogo height={14} /></span></p>
      </div>
      <Machine />
    </div>
  </section>
);

export default Hero;
