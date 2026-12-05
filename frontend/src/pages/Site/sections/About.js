import React from "react";
import { Banknote, Bell, BookOpen, Bot, Building2, FileText, LineChart, ListChecks, Megaphone, Phone, RefreshCw, Route, Shuffle, Target, Users } from "lucide-react";

import { spot } from "../motion";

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
      [Bot, "IA que qualifica o lead", "Atende a qualquer hora e passa para o consultor com o resumo do que já foi dito."],
      [Route, "Processo comercial guiado", "O consultor vê o próximo passo e a IA sugere a resposta, no jeito dele."],
      [BookOpen, "Grades e proposta", "A grade do curso vai na conversa e o consultor gera a proposta de bolsa em poucos cliques."],
      [Megaphone, "Campanhas e acompanhamento", "Disparo em massa só para quem aceitou, com retomada de quem parou de responder."],
    ],
  },
  {
    title: "Números de WhatsApp",
    items: [
      [Phone, "Número oficial da Meta", "Dispare pelo número oficial e deixe a resposta cair em outro número do polo."],
      [Shuffle, "Do oficial para o QR Code", "A conversa passa do número oficial para o WhatsApp por QR Code, com o histórico."],
    ],
  },
  {
    title: "Cobrança",
    items: [
      [Banknote, "Taxa de matrícula automática", "Boleto com Pix; o consultor recebe a parte dele na hora, direto na conta."],
      [FileText, "Boletos dos alunos", "Envio dos boletos de cada polo, por WhatsApp, com conferência antes de sair."],
    ],
  },
  {
    title: "Alunos e tutoria",
    items: [
      [ListChecks, "Ambientação acompanhada", "Quem está entrando é acompanhado em etapas, com prazo para o tutor."],
      [Users, "Retenção", "Aviso ao tutor e mensagem para o aluno que ficou um tempo sem falar."],
      [RefreshCw, "Rematrícula", "Campanha para quem precisa renovar, dentro do prazo."],
      [Bell, "Atividades e provas", "Aviso de atividade e lembrete de prova no número da tutoria."],
    ],
  },
  {
    title: "Gestão do polo",
    items: [
      [LineChart, "IA que observa o time", "Mostra onde converte, onde para e por que se perde matrícula."],
      [Target, "Metas e ritmo", "A meta do semestre de cada polo, o ritmo esperado e a previsão."],
      [Users, "Equipe do polo", "Consultores e tutores, cada um com a sua fila e o seu desempenho."],
      [Building2, "Mais de uma universidade", "O mesmo sistema atende as universidades do grupo, cada uma com a sua marca."],
    ],
  },
];

const About = () => (
  <section id="plataforma" className="sl-about">
    <div className="st-wrap">
      <div className="sl-head sl-rv">
        <span className="sl-eb">Plataforma Ingressa</span>
        <h2 className="sl-h2">Feita para quem mantém um polo de EAD e semipresencial</h2>
        <p className="sl-sub">Do primeiro contato do futuro aluno à matrícula e ao acompanhamento do estudante, o seu polo trabalha num painel só, com a sua equipe e as suas universidades.</p>
      </div>
      <div className="sl-about-g">
        {BLOCKS.map(([t, p]) => (
          <div key={t} className="sl-about-b sl-rv"><h3>{t}</h3><p>{p}</p></div>
        ))}
      </div>
      <div className="sl-about-groups" aria-label="Tudo o que o mantenedor tem">
        {GROUPS.map((g) => (
          <section key={g.title} className={`sl-about-grp sl-rv g${g.items.length}`}>
            <h3>{g.title}</h3>
            <ul>
              {g.items.map(([Icon, t, p]) => (
                <li key={t} onMouseMove={spot}><span aria-hidden="true"><Icon size={20} /></span><div><b>{t}</b><p>{p}</p></div></li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  </section>
);

export default About;
