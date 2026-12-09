// As telas novas e o que cada uma muda, num lugar só. A LISTA vem do servidor (as chaves de company.uiV2, em GET /company/public): uma chave
// nova aparece sozinha na página "Telas novas"; aqui ficam o nome e a frase de cada uma (sem frase, aparece o nome da chave).
export const SCREEN_INFO = {
  all: { name: "Todas as telas novas", text: "Liga de uma vez todas as telas desta lista, inclusive as que chegarem depois." },
  menu: { name: "Menu lateral", text: "Busca de telas (Ctrl+K), grupos Análises e Administração, lista ao lado em Automações e Agentes, dicas de ajuda e o sino com abas." },
  boasvindas: { name: "Boas-vindas", text: "Primeiros passos com progresso e um guia curto para cada perfil." },
  caixa: { name: "Caixa de atendimento", text: "Filtros por canal, janela de 24 h, última mensagem e ordem, e atalhos Com IA, Com erro e Agendadas na lista de conversas. A conversa aberta não muda." },
  conexoes: { name: "Conexões", text: "Catálogo de canais e a conexão por QR Code na mesma janela." },
  dashboard: { name: "Painel", text: "Os números do atendimento num painel." },
  automacoes: { name: "Automações", text: "Lista dos fluxos por grupo, com liga e desliga na linha, exportar e importar." },
  agentes: { name: "Agentes de IA", text: "Duplicar um agente, aviso antes de ligar um agente em todos os números e a seção Análises de cada agente." },
  boletos: { name: "Boletos", text: "Mês, polo, busca e situação numa linha, resumo curto e a lista de alunos com uma ação por linha." },
  config: { name: "Configurações", text: "Página inicial com busca e pendências, lista fixa à esquerda e grupos que abrem e fecham." },
  stats: { name: "Estatísticas", text: "Um lugar só, com Visão geral, Comercial, Atendimento, Captação, Tutoria e Site no alto, números com a variação e seções que abrem e fecham." },
};

// a chave de configuração de cada tela ("all" é a chave geral)
export const settingKeyOf = (screen) => (screen === "all" ? "ui_v2" : `ui_v2_${screen}`);

// as telas que o servidor conhece, "Todas" primeiro, depois na ordem desta lista (as desconhecidas no fim)
export const screensOf = (uiV2) => {
  const keys = uiV2 && typeof uiV2 === "object" ? Object.keys(uiV2) : [];
  const order = Object.keys(SCREEN_INFO);
  const rank = (k) => (order.includes(k) ? order.indexOf(k) : order.length);
  return [...keys].sort((a, b) => rank(a) - rank(b));
};

export const infoOf = (screen) => SCREEN_INFO[screen] || { name: screen, text: "Tela nova." };
