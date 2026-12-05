import React, { useState } from "react";
import { Banknote, Bell, BookOpen, Bot, Building2, FileText, LineChart, ListChecks, Megaphone, Phone, RefreshCw, Route, Shuffle, Target, Users } from "lucide-react";

import { spot, useAutoStep, useInView } from "../motion";
import GlassIcon from "../GlassIcon";

// "O que é a Plataforma Ingressa": right after the opening, for who maintains a polo of an EAD or semi-presencial college. Only what the
// system does today (docs: ANALYTICS, UNIVERSIDADES, COBRANCA-REVENDA, AGENTE-COMERCIAL, WHATSAPP-NUMEROS, BOLETOS): no price, deadline or result is promised here.

const BLOCKS = [
  ["O que é", "Atendimento por WhatsApp, Instagram, Messenger e Telegram, funil de matrículas, assistente virtual e tutoria, juntos no mesmo sistema."],
  ["Para quem é", "Para o mantenedor de polo de faculdade EAD ou semipresencial, que tem consultores, tutores e coordenação para organizar e metas de matrícula para bater."],
  ["O que resolve", "Lead sem resposta fora do horário, matrícula que se perde no meio da conversa e meta do polo acompanhada em planilha."],
];

// everything the owner gets, in four short groups
const GROUPS = [
  {
    title: "Captação e comercial",
    items: [
      [Bot, "IA que qualifica o lead", "Atende a qualquer hora e passa para o consultor com o resumo do que já foi dito.", ["Atende 24 h", "Resumo para o consultor", "Passa na hora certa"]],
      [Route, "Processo comercial guiado", "O consultor vê o próximo passo e a IA sugere a resposta, no jeito dele.", ["Próximo passo", "Resposta sugerida", "Jeito do consultor"]],
      [BookOpen, "Grades e proposta", "A grade do curso vai na conversa e o consultor gera a proposta de bolsa em poucos cliques.", ["Grade na conversa", "Proposta de bolsa", "Poucos cliques"]],
      [Megaphone, "Campanhas e acompanhamento", "Disparo em massa só para quem aceitou, com retomada de quem parou de responder.", ["Só quem aceitou", "Retomada", "Em massa"]],
    ],
  },
  {
    title: "Números de WhatsApp",
    items: [
      [Phone, "Número oficial da Meta", "Dispare pelo número oficial e deixe a resposta cair em outro número do polo.", ["Disparo oficial", "Resposta em outro número", "Por polo"]],
      [Shuffle, "Do oficial para o QR Code", "A conversa passa do número oficial para o WhatsApp por QR Code, com o histórico.", ["Mesma conversa", "Com histórico", "Sem perder o lead"]],
    ],
  },
  {
    title: "Cobrança",
    items: [
      [Banknote, "Taxa de matrícula automática", "O consultor gera o boleto com Pix; se o polo repassar um valor, ele cai na hora na conta do consultor.", ["Boleto com Pix", "Divisão automática", "O polo decide o repasse"]],
      [FileText, "Boletos dos alunos", "Envio dos boletos de cada polo, por WhatsApp, com conferência antes de sair.", ["Por polo", "Por WhatsApp", "Conferência antes de sair"]],
    ],
  },
  {
    title: "Alunos e tutoria",
    items: [
      [ListChecks, "Ambientação acompanhada", "Quem está entrando é acompanhado em etapas, com prazo para o tutor.", ["Etapas", "Prazo para o tutor", "Quem está entrando"]],
      [Users, "Retenção", "Aviso ao tutor e mensagem para o aluno que ficou um tempo sem falar.", ["Aviso ao tutor", "Mensagem ao aluno", "Tempo sem falar"]],
      [RefreshCw, "Rematrícula", "Campanha para quem precisa renovar, dentro do prazo.", ["Campanha", "Dentro do prazo", "Quem precisa renovar"]],
      [Bell, "Atividades e provas", "Aviso de atividade e lembrete de prova no número da tutoria.", ["Aviso de atividade", "Lembrete de prova", "Número da tutoria"]],
    ],
  },
  {
    title: "Gestão do polo",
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

// the owner explores by group (tabs) and by feature; it also walks by itself while on screen, until a person chooses
const About = () => {
  const [ref, on] = useInView(0.25);
  const [paused, setPaused] = useState(false);
  const [i, setI] = useAutoStep(FLAT.length, 5500, on && !paused);
  const pick = (n) => { setPaused(true); setI(n); };
  const { gi, it } = FLAT[i];
  const [Icon, title, text, tags] = it;
  return (
    <section id="plataforma" className="sl-about sl-dots">
      <div className="st-wrap">
        <div className="sl-head sl-rv">
          <span className="sl-eb">Plataforma Ingressa</span>
          <h2 className="sl-h2">Feita para quem mantém um polo de EAD e semipresencial</h2>
          <p className="sl-sub">Do primeiro contato do futuro aluno à matrícula e ao acompanhamento do estudante, o seu polo trabalha num painel só, com a sua equipe e as suas universidades.</p>
        </div>
        <dl className="sl-about-strip sl-rv">
          {BLOCKS.map(([t, p]) => (<div key={t}><dt>{t}</dt><dd>{p}</dd></div>))}
        </dl>
        <div className="sl-ax sl-rv" ref={ref} onMouseEnter={() => setPaused(true)} aria-label="Tudo o que o mantenedor tem">
          <div className="sl-ax-tabs" role="tablist" aria-orientation="vertical">
            {GROUPS.map((g, n) => (
              <button key={g.title} type="button" role="tab" id={`ax-t${n}`} aria-selected={n === gi} aria-controls={`ax-p${n}`} className={n === gi ? "on" : ""} onClick={() => pick(FIRST[n])}>
                <span>{g.title}</span><em>{g.items.length}</em>
              </button>
            ))}
          </div>
          <div className="sl-ax-stage">
            {GROUPS.map((g, n) => (
              <div key={g.title} role="tabpanel" id={`ax-p${n}`} aria-labelledby={`ax-t${n}`} hidden={n !== gi} className="sl-ax-list">
                {g.items.map(([Ic, t, p]) => {
                  const idx = FLAT.findIndex((x) => x.it[1] === t);
                  return (
                    <button key={t} type="button" className={idx === i ? "on" : ""} aria-pressed={idx === i} onClick={() => pick(idx)} onMouseMove={spot}>
                      <span aria-hidden="true"><Ic size={18} /></span><b>{t}</b><small className="sr-only">{p}</small>
                    </button>
                  );
                })}
              </div>
            ))}
            <div className="sl-ax-card" key={i} aria-live="polite">
              <span className="sl-ax-ic gl" aria-hidden="true"><GlassIcon icon={Icon} size={84} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
              <ul>{tags.map((t) => <li key={t}>{t}</li>)}</ul>
              {!paused && <i className="sl-ax-bar" style={{ animationDuration: "5500ms" }} />}
            </div>
            <div className="sl-ax-nav">
              <button type="button" onClick={() => pick((i + FLAT.length - 1) % FLAT.length)} aria-label="Anterior">‹</button>
              <span>{i + 1} / {FLAT.length}</span>
              <button type="button" onClick={() => pick((i + 1) % FLAT.length)} aria-label="Próximo">›</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;
