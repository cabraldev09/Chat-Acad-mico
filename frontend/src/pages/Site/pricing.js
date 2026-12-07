// The plans shown on the site. The values are the reference prices of docs/PLANOS.md (December 2026); change them here and in that
// document together. The limits are the ones the installation enforces (backend/src/helpers/Plan.ts: MAX_USUARIOS, MAX_POLOS,
// MAX_OFICIAIS, WHATSAPP_MAX_QR, IA_TETO_DIARIO_USD and MODULOS).
// Only what is live in production is listed. The scheduling of posts on Instagram and Facebook comes in when its PR is on main.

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
      "Comentário vira DM: quem comenta a palavra-chave no Instagram recebe o Direct na hora, com botões de link",
      "DM vira lead: o agente de IA responde, qualifica e o CRM acompanha até a matrícula",
      "Página de captura e página de links do polo, com o contato direto no CRM",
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
      "Exigir follow antes de entregar o material no Direct",
      "Até 10 variações de mensagem, para não parecer robô",
      "Resposta pública automática no comentário",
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
      "Opere tudo pelo Claude, ChatGPT ou Cursor via MCP, sem preencher formulário",
      "Escolha do modelo da IA: OpenAI, Anthropic ou Gemini",
    ],
  },
];

export const FULL = {
  name: "Gestão Completa",
  for: "A nossa equipe opera o comercial do seu polo com você.",
  from: "3.900",
  perEnrollment: "R$ 80 a R$ 150 por matrícula paga",
  setup: "3.997",
  features: ["Tudo liberado, sem limite de usuários e polos", "Atendimento e CRM operados pela nossa equipe", "Envio dos boletos feito por nós", "Teto de IA combinado em contrato"],
};

export const NOTES = [
  "A taxa da Meta por conversa da API oficial é repassada à parte.",
  "Na taxa de matrícula paga, a Plataforma Ingressa cobra 7,82%.",
];

// the table of /site/planos: one value per plan, in the order Essencial, Profissional, Avançado, Gestão Completa (true: included,
// false: not included, text: the limit)
export const COMPARE = [
  { group: "Equipe e números", rows: [
    ["Usuários", ["3", "6", "12", "Sob medida"]],
    ["Usuário extra", ["R$ 59", "R$ 49", "R$ 39", "Incluído"]],
    ["Polos", ["1", "Até 3", "Até 10", "Sob medida"]],
    ["Números de WhatsApp por QR Code", ["1", "1", "2", "Sob medida"]],
    ["Números oficiais da Meta", [false, "1", "2", "Sob medida"]],
    ["Respostas de IA por mês", ["Cerca de 1.500", "Cerca de 5.000", "Cerca de 15.000", "Em contrato"]],
  ] },
  { group: "Atendimento e captação", rows: [
    ["Caixa de entrada com WhatsApp, Instagram, Messenger e Telegram", [true, true, true, true]],
    ["Assistente de IA e copiloto do consultor", [true, true, true, true]],
    ["Comentário no Instagram vira conversa no Direct", [true, true, true, true]],
    ["Página de captura e página de links do polo", [true, true, true, true]],
    ["Campanhas em massa e retomada", [false, true, true, true]],
    ["Fluxos de atendimento em blocos", [false, true, true, true]],
  ] },
  { group: "CRM e matrícula", rows: [
    ["Funil de matrículas, grade e proposta de bolsa", [true, true, true, true]],
    ["Taxa de matrícula com Pix e repasse ao consultor", [true, true, true, true]],
    ["Boletos dos alunos por WhatsApp", [true, true, true, true]],
    ["Análise curricular e análise acadêmica", [false, true, true, true]],
  ] },
  { group: "Alunos e gestão", rows: [
    ["Relatórios e estatísticas", [true, true, true, true]],
    ["Tutoria: ambientação, retenção e rematrícula", [false, false, true, true]],
    ["Metas e ritmo de cada polo", [false, false, true, true]],
    ["Programa de afiliados", [false, false, true, true]],
  ] },
  { group: "IA e integrações", rows: [
    ["Escolha do modelo: OpenAI, Anthropic ou Gemini", [false, false, true, true]],
    ["Operar pelo Claude, ChatGPT ou Cursor via MCP", [false, false, true, true]],
  ] },
  { group: "Implantação e operação", rows: [
    ["Implantação, uma vez", ["R$ 997", "R$ 1.997", "R$ 3.497", "R$ 3.997"]],
    ["Nossa equipe opera o atendimento e o CRM", [false, false, false, true]],
  ] },
];
