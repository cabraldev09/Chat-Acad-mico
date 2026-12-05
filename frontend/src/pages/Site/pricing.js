// The plans shown on the site. The values are the reference prices of docs/PLANOS.md (December 2026); change them here and in that
// document together. The limits are the ones the installation enforces (backend/src/helpers/Plan.ts: MAX_USUARIOS, MAX_POLOS,
// MAX_OFICIAIS, WHATSAPP_MAX_QR, IA_TETO_DIARIO_USD and MODULOS). Every feature listed is what the plan's modules turn on today.

export const PLANS = [
  {
    id: "essencial",
    name: "Essencial",
    for: "Para o polo que está começando a organizar o atendimento.",
    price: "497",
    setup: "997",
    limits: ["3 usuários (extra R$ 59)", "1 polo", "1 número de WhatsApp por QR Code", "Cerca de 1.500 respostas de IA por mês"],
    intro: "O núcleo completo:",
    features: [
      "Caixa de entrada com WhatsApp, Instagram, Messenger e Telegram",
      "Assistente de IA que qualifica e passa ao consultor",
      "Copiloto que sugere a resposta ao consultor",
      "CRM e funil de matrículas",
      "Proposta de bolsa com a previsão até o fim do curso",
      "Grade do curso enviada na conversa",
      "Taxa de matrícula com Pix e repasse ao consultor",
      "Boletos dos alunos por WhatsApp",
      "Relatórios e estatísticas",
    ],
  },
  {
    id: "profissional",
    name: "Profissional",
    for: "Para o polo com equipe de consultores e campanhas.",
    price: "997",
    setup: "1.997",
    featured: true,
    limits: ["6 usuários (extra R$ 49)", "Até 3 polos", "1 número por QR Code e 1 oficial da Meta", "Cerca de 5.000 respostas de IA por mês"],
    intro: "Tudo do Essencial, mais:",
    features: [
      "Número oficial da Meta, com resposta noutro número do polo",
      "Campanhas em massa só para quem aceitou",
      "Retomada de quem parou de responder",
      "Fluxos de atendimento em blocos",
      "Análise curricular do histórico do aluno",
      "Análise acadêmica e previsão de formatura",
    ],
  },
  {
    id: "avancado",
    name: "Avançado",
    for: "Para o grupo com vários polos, tutoria e indicação.",
    price: "1.897",
    setup: "3.497",
    limits: ["12 usuários (extra R$ 39)", "Até 10 polos", "2 números por QR Code e 2 oficiais", "Cerca de 15.000 respostas de IA por mês"],
    intro: "Tudo do Profissional, mais:",
    features: [
      "Tutoria: ambientação, retenção e rematrícula",
      "Avisos de atividade e de prova no número da tutoria",
      "Programa de afiliados com link de indicação",
      "Metas e ritmo de cada polo",
      "Mais de uma universidade, cada uma com a sua marca",
    ],
  },
];

export const FULL = {
  name: "Gestão Completa",
  for: "A nossa equipe opera o comercial do seu polo com você.",
  price: "Sob consulta",
  setup: "3.997",
  features: ["Tudo liberado, sem limite de usuários e polos", "Atendimento e CRM operados pela nossa equipe", "Envio dos boletos feito por nós", "Teto de IA combinado em contrato"],
};

// What is being built and enters the plans when ready (docs/CONSTRUIR-AUTOMATEFLOW.md). Shown as "Em breve": never as working today.
export const SOON = [
  ["ig", "Comentário vira conversa", "Quem comenta a palavra-chave no post do Instagram recebe o Direct na hora e vira lead."],
  ["capt", "Página de captura do polo", "Formulário com a marca do polo; o contato cai no CRM com a origem marcada."],
  ["links", "Página de links do polo", "Os links do polo numa página só, para a bio do Instagram."],
  ["mcp", "Operar pelo Claude", "Peça ao Claude ou a outro assistente, por mensagem, e ele faz no sistema (MCP)."],
  ["ia", "Mais modelos de IA", "Escolha o modelo da assistente: Gemini e outros, além dos atuais."],
  ["post", "Agendamento de posts", "Reels, carrosséis e stories do Instagram agendados no calendário."],
];

export const NOTES = [
  "A taxa da Meta por conversa da API oficial é repassada à parte.",
  "Na taxa de matrícula paga, a Plataforma Ingressa cobra 7,82%.",
];
