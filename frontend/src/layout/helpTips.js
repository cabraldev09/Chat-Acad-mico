// Dicas de ajuda por tela (ESP-025, T01, atrás da chave ui_v2_menu): um aviso curto no alto da tela, que a pessoa dispensa ("não mostrar de novo").
// Os textos são nossos. Só telas que não são do CRM, da proposta nem das análises (essas ficam como estão). A chave de cada dica é a que vai
// para as preferências da pessoa (PUT /me/preferences, helpDismissed).
export const TIPS = [
  { key: "tickets", prefix: "/tickets", title: "Conversas", text: "Aqui ficam as conversas dos seus canais. Escolha uma na lista para responder, anotar ou transferir." },
  { key: "contatos", prefix: "/contacts", title: "Contatos", text: "A lista de contatos da empresa. Use a busca para achar uma pessoa e abra o cadastro para ver o histórico." },
  { key: "agendamentos", prefix: "/schedules", title: "Agendamentos", text: "Mensagens programadas para sair em outro dia ou horário. Confira a data antes de salvar." },
  { key: "campanhas", prefix: "/campaigns", title: "Campanhas", text: "Envie uma mensagem para uma lista de contatos. Confira a lista e o modelo antes de disparar." },
  { key: "estatisticas", prefix: "/estatisticas", title: "Estatísticas", text: "Os números da equipe por período. Troque o período e o polo no alto para comparar." },
  { key: "fluxos", prefix: "/chatbot", title: "Chatbot e fluxos", text: "Fluxos são conversas automáticas montadas em blocos. Só um fluxo publicado passa a valer; o rascunho fica guardado." },
  { key: "agentes", prefix: "/ai-agents", title: "Agentes de IA", text: "Agentes de IA respondem os leads. Ligue um agente só depois de conferir a chave da IA e o que ele sabe." },
  { key: "conexoes", prefix: "/connections", title: "Conexões", text: "Conecte o WhatsApp, o Instagram e os outros canais. Um canal desconectado deixa de receber conversas." },
  { key: "boletos", prefix: "/boletos", title: "Boletos", text: "Os boletos dos alunos, por polo e mês. Nada é enviado aos alunos sem um lote aprovado." },
  { key: "configuracoes", prefix: "/configuracoes", title: "Configurações", text: "As configurações da empresa e da equipe. A busca no alto acha a configuração pela palavra." },
];

// a dica da tela aberta (o endereço mais específico vence; sem dica, null)
export const tipFor = (pathname) => {
  const path = String(pathname || "");
  const hit = TIPS.filter((t) => path === t.prefix || path.startsWith(`${t.prefix}/`)).sort((a, b) => b.prefix.length - a.prefix.length);
  return hit[0] || null;
};
