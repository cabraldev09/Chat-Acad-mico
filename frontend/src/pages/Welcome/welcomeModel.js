import { buildMenu, flatMenu } from "../../layout/menuModel";

// Boas-vindas (ESP-025, T07, atrás da chave ui_v2_boasvindas). Os cinco passos do começo são os do servidor (GET /system/getting-started, que só
// conta); os outros passos ficam em "Depois". Quem não é da gestão não vê passo de configuração: vê um guia curto do próprio trabalho.
export const CORE = ["empresa", "polos", "equipe", "canal", "agente"];

// a ordem em que a pessoa faz: os cinco passos do começo, na ordem de CORE
export const coreSteps = (steps) => CORE.map((key) => (steps || []).find((s) => s.key === key)).filter(Boolean);
export const otherSteps = (steps) => (steps || []).filter((s) => !CORE.includes(s.key));
export const coreDone = (steps) => coreSteps(steps).filter((s) => s.ok).length;
// o primeiro passo do começo que falta (o que abre já expandido)
export const nextCore = (steps) => (coreSteps(steps).find((s) => !s.ok) || {}).key || null;

// o guia do próprio trabalho: o que cada perfil faz primeiro e para onde ir. Só entra a tela que o menu mostra para a pessoa.
const GUIDE = {
  consultor: [
    ["/tickets", "Conversas", "Responda quem escreveu primeiro: é onde o lead espera."],
    ["/crm", "Funil de captação", "Veja os seus leads por etapa e mova cada um quando avançar."],
    ["/crm/tarefas", "Tarefas", "O que está atrasado e o que vence hoje, para não perder o retorno."],
    ["/crm/propostas", "Propostas", "Monte a proposta de bolsa e envie ao lead."],
    ["/meu-desempenho", "Meu desempenho", "Os seus números e a sua meta."],
  ],
  tutor: [
    ["/tickets", "Conversas", "Os alunos escrevem por aqui; responda e registre."],
    ["/meus-alunos", "Meus alunos", "A ambientação e quem precisa de contato."],
    ["/analise-academica", "Análise acadêmica", "A situação acadêmica de cada aluno."],
    ["/estatisticas/tutoria", "Minha tutoria", "Os números do seu trabalho."],
  ],
  relacionamento: [
    ["/tickets", "Conversas", "O atendimento começa por aqui."],
    ["/crm/tarefas", "Tarefas", "O que está atrasado e o que vence hoje."],
    ["/quickAnswers", "Respostas Rápidas", "Mensagens prontas para responder mais depressa."],
  ],
};
GUIDE.academico = GUIDE.tutor;

export const guideFor = (user, company) => {
  const role = (user && user.role) || "consultor";
  const wanted = GUIDE[role] || GUIDE.consultor;
  const visible = new Set(flatMenu(buildMenu({ user, whatsApps: [], company, billetsArea: false })).map((i) => i.to));
  return wanted.filter(([to]) => visible.has(to)).map(([to, label, text]) => ({ to, label, text }));
};
