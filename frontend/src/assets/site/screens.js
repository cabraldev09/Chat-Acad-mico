import inbox from "./inbox.webp";
import proposal from "./proposal.webp";
import crm from "./crm.webp";
import agent from "./agent.webp";
import flows from "./flows.webp";

// The real screens of the system shown on the site. This is the ONLY place the site uses screenshots: the bands of each area are drawn in
// code, so a change in the system only asks to swap the files here. How to regenerate them: docs/SITE-CAPTURAS.md.
// Each entry: tab title, caption under the screen, the image, and the alternative text (what the screen shows, for the screen reader).
const SCREENS = [
  { title: "Caixa de entrada", caption: "Contato, histórico e responsável de cada conversa, por polo, equipe e consultor.", src: inbox, alt: "Caixa de entrada com as conversas dos leads e a janela de atendimento" },
  { title: "Proposta", caption: "A proposta com a previsão de cada semestre até o fim do curso, pronta para enviar. Dados de exemplo.", src: proposal, alt: "Estúdio da proposta com o formulário do curso e da turma ao lado do documento com a projeção por semestre" },
  { title: "Funil do CRM", caption: "Cada lead na etapa em que está, com o responsável e a próxima ação.", src: crm, alt: "Funil de captação do CRM com as colunas das etapas" },
  { title: "Teste da assistente", caption: "O que a assistente decidiu em cada mensagem, antes de ligar para os leads.", src: agent, alt: "Teste da assistente mostrando o que ela decidiu em cada mensagem" },
  { title: "Fluxos", caption: "O roteiro do atendimento montado em blocos, sem programar.", src: flows, alt: "Editor visual de fluxos de atendimento" },
];

export default SCREENS;
