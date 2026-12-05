import React, { useState } from "react";
import { ArrowRight, BadgeCheck, Banknote, Bell, BookOpen, Bot, Building2, Compass, FileText, LineChart, ListChecks, Megaphone, Phone, RefreshCw, Route, Shuffle, Target, Users, Wrench } from "lucide-react";

import { spot, useAutoStep, useInView } from "../motion";
import GlassIcon from "../GlassIcon";
import Seal from "../Seal";

// "O que é a Plataforma Ingressa" (remodeled after the references: the five areas as connected glass cards, like the steps of the
// Alcy page, and the detail as a list at the left with the panel at the right, like the AutomateFlow page): right after the opening, for who maintains a polo of an EAD or semi-presencial college. Only what the
// system does today (docs: ANALYTICS, UNIVERSIDADES, COBRANCA-REVENDA, AGENTE-COMERCIAL, WHATSAPP-NUMEROS, BOLETOS): no price, deadline or result is promised here.

const BLOCKS = [
  [Compass, "O que é", "Atendimento por WhatsApp, Instagram, Messenger e Telegram, funil de matrículas, assistente virtual e tutoria, juntos no mesmo sistema."],
  [Users, "Para quem é", "Para o mantenedor de polo de faculdade EAD ou semipresencial, que tem consultores, tutores e coordenação para organizar e metas de matrícula para bater."],
  [Wrench, "O que resolve", "Lead sem resposta fora do horário, matrícula que se perde no meio da conversa e meta do polo acompanhada em planilha."],
];

// everything the owner gets, in four short groups
const GROUPS = [
  {
    title: "Captação e comercial",
    Icon: Bot,
    items: [
      [Bot, "IA que qualifica o lead", "Atende a qualquer hora e passa para o consultor com o resumo do que já foi dito.", ["Atende 24 h", "Resumo para o consultor", "Passa na hora certa"]],
      [Route, "Processo comercial guiado", "O consultor vê o próximo passo e a IA sugere a resposta, no jeito dele.", ["Próximo passo", "Resposta sugerida", "Jeito do consultor"]],
      [BookOpen, "Grades e proposta", "A grade do curso vai na conversa e o consultor gera a proposta de bolsa em poucos cliques.", ["Grade na conversa", "Proposta de bolsa", "Poucos cliques"]],
      [Megaphone, "Campanhas e acompanhamento", "Disparo em massa só para quem aceitou, com retomada de quem parou de responder.", ["Só quem aceitou", "Retomada", "Em massa"]],
    ],
  },
  {
    title: "Números de WhatsApp",
    Icon: Phone,
    items: [
      [Phone, "Número oficial da Meta", "Dispare pelo número oficial e deixe a resposta cair em outro número do polo.", ["Disparo oficial", "Resposta em outro número", "Por polo"]],
      [Shuffle, "Do oficial para o QR Code", "A conversa passa do número oficial para o WhatsApp por QR Code, com o histórico.", ["Mesma conversa", "Com histórico", "Sem perder o lead"]],
    ],
  },
  {
    title: "Cobrança",
    Icon: Banknote,
    items: [
      [Banknote, "Taxa de matrícula automática", "O consultor gera o boleto com Pix; se o polo repassar um valor, ele cai na hora na conta do consultor.", ["Boleto com Pix", "Divisão automática", "O polo decide o repasse"]],
      [FileText, "Boletos dos alunos", "Envio dos boletos de cada polo, por WhatsApp, com conferência antes de sair.", ["Por polo", "Por WhatsApp", "Conferência antes de sair"]],
    ],
  },
  {
    title: "Alunos e tutoria",
    Icon: ListChecks,
    items: [
      [ListChecks, "Ambientação acompanhada", "Quem está entrando é acompanhado em etapas, com prazo para o tutor.", ["Etapas", "Prazo para o tutor", "Quem está entrando"]],
      [Users, "Retenção", "Aviso ao tutor e mensagem para o aluno que ficou um tempo sem falar.", ["Aviso ao tutor", "Mensagem ao aluno", "Tempo sem falar"]],
      [RefreshCw, "Rematrícula", "Campanha para quem precisa renovar, dentro do prazo.", ["Campanha", "Dentro do prazo", "Quem precisa renovar"]],
      [Bell, "Atividades e provas", "Aviso de atividade e lembrete de prova no número da tutoria.", ["Aviso de atividade", "Lembrete de prova", "Número da tutoria"]],
    ],
  },
  {
    title: "Gestão do polo",
    Icon: LineChart,
    items: [
      [LineChart, "IA que observa o time", "Mostra onde converte, onde para e por que se perde matrícula.", ["Onde converte", "Onde para", "Por que perde"]],
      [Target, "Metas e ritmo", "A meta do semestre de cada polo, o ritmo esperado e a previsão.", ["Meta do semestre", "Ritmo esperado", "Previsão"]],
      [Users, "Equipe do polo", "Consultores e tutores, cada um com a sua fila e o seu desempenho.", ["Consultores", "Tutores", "Fila de cada um"]],
      [Building2, "Mais de uma universidade", "O mesmo sistema atende as universidades do grupo, cada uma com a sua marca.", ["Marca de cada uma", "Mesmo sistema", "Grupo"]],
    ],
  },
];

const FLAT = GROUPS.flatMap((g, gi) => g.items.map((it) => ({ gi, it })));
const FIRST = GROUPS.map((g, gi) => FLAT.findIndex((x) => x.gi === gi));

// the owner explores by area (the five cards, which are tabs) and by feature (the list); it also walks by itself while on screen, until a
// person chooses
const About = () => {
  const [ref, on] = useInView(0.25);
  const [paused, setPaused] = useState(false);
  const [i, setI] = useAutoStep(FLAT.length, 5500, on && !paused);
  const pick = (n) => { setPaused(true); setI(n); };
  const { gi, it } = FLAT[i];
  const [Icon, title, text, tags] = it;
  const g = GROUPS[gi];
  return (
    <section id="plataforma" className="sl-about sl-ab2 sl-dots">
      <div className="st-wrap">
        <div className="sl-head sl-rv">
          <span className="sl-pill dark">Plataforma Ingressa</span>
          <h2 className="sl-h2 big">Feita para quem mantém um polo de EAD e semipresencial. <span className="sl-hl">Tudo num painel só.</span></h2>
          <p className="sl-sub">Do primeiro contato do futuro aluno à matrícula e ao acompanhamento do estudante, com a sua equipe e as suas universidades.</p>
        </div>
        <dl className="sl-ab2-why sl-rv">
          {BLOCKS.map(([Ic, t, p]) => (<div key={t}><GlassIcon icon={Ic} size={52} float={false} /><span><dt>{t}</dt><dd>{p}</dd></span></div>))}
        </dl>
        <div className="sl-rv" ref={ref} onMouseEnter={() => setPaused(true)} aria-label="Tudo o que o mantenedor tem">
          <div className="sl-ab2-areas" role="tablist" aria-label="Áreas da plataforma">
            {GROUPS.map((x, n) => (
              <React.Fragment key={x.title}>
                {n > 0 && <span className="sl-ab2-arrow" aria-hidden="true"><ArrowRight size={16} /></span>}
                <button type="button" role="tab" id={`ax-t${n}`} aria-selected={n === gi} aria-controls={`ax-p${n}`} className={`sl-ab2-area ${n === gi ? "on" : ""}`} onClick={() => pick(FIRST[n])} onMouseMove={spot}>
                  <span className="top"><em>{String(n + 1).padStart(2, "0")}</em><small>{x.items.length} recursos</small></span>
                  <GlassIcon icon={x.Icon} size={64} float={n === gi} />
                  <b>{x.title}</b>
                  <span className="names">{x.items.map((y) => y[1]).join(" · ")}</span>
                </button>
              </React.Fragment>
            ))}
          </div>
          <div className="sl-ab2-detail">
            {GROUPS.map((x, n) => (
              <div key={x.title} role="tabpanel" id={`ax-p${n}`} aria-labelledby={`ax-t${n}`} hidden={n !== gi} className="sl-ax-list">
                {x.items.map(([Ic, t, p]) => {
                  const idx = FLAT.findIndex((f) => f.it[1] === t);
                  return (
                    <button key={t} type="button" className={idx === i ? "on" : ""} aria-pressed={idx === i} onClick={() => pick(idx)}>
                      <span className="ic" aria-hidden="true"><Ic size={20} /></span>
                      <span className="tx"><b>{t}</b><small>{p}</small></span>
                    </button>
                  );
                })}
              </div>
            ))}
            <div className="sl-ax-card" key={i} aria-live="polite">
              <span className="sl-ab2-seal"><Seal text={g.title} icon={BadgeCheck} size={104} /></span>
              <GlassIcon icon={Icon} size={128} />
              <span className="area">{g.title}</span>
              <h3>{title}</h3>
              <p>{text}</p>
              <ul>{tags.map((t) => <li key={t}>{t}</li>)}</ul>
              <div className="sl-ax-nav">
                <button type="button" onClick={() => pick((i + FLAT.length - 1) % FLAT.length)} aria-label="Anterior">‹</button>
                <span>{i + 1} / {FLAT.length}</span>
                <button type="button" onClick={() => pick((i + 1) % FLAT.length)} aria-label="Próximo">›</button>
              </div>
              {!paused && <i className="sl-ax-bar" style={{ animationDuration: "5500ms" }} />}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;
