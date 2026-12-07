// The ONE list of what every indicator means. The management center and the consultant's own screen read these definitions
// (GET /analytics/definitions) and both are computed by AnalyticsService.computeMetrics: same period, same scope, same rules, same numbers.
export interface KpiDefinition {
  key: string;
  label: string;
  unit: "count" | "percent" | "minutes" | "money";
  // "period" = what happened inside the chosen period; "now" = the situation at this moment
  kind: "period" | "now";
  description: string;
}

export const KPI_DEFINITIONS: KpiDefinition[] = [
  { key: "attendances", label: "Conversas atendidas", unit: "count", kind: "period", description: "Conversas (tickets) de clientes em que a pessoa enviou ao menos uma mensagem no período. Cada conversa conta uma vez, quantas mensagens tiver. Sem grupos, histórico, equipe e contatos pessoais." },
  { key: "peopleContacted", label: "Pessoas contatadas", unit: "count", kind: "period", description: "Pessoas diferentes que receberam ao menos uma mensagem da pessoa no período. Quem tem duas conversas conta uma vez." },
  { key: "messagesSent", label: "Mensagens enviadas", unit: "count", kind: "period", description: "Mensagens digitadas e enviadas por uma pessoa pelo sistema (autoria real, uma por envio). Mensagens da IA, de campanhas automáticas e de robôs nunca entram. Abrir uma conversa não conta." },
  { key: "reactivated", label: "Contatos reativados", unit: "count", kind: "period", description: "Conversas em que a pessoa escreveu depois de 7 dias ou mais sem nenhuma mensagem de ninguém." },
  { key: "leadsWorked", label: "Leads trabalhados", unit: "count", kind: "period", description: "Leads distintos em que a pessoa registrou uma atividade (anotação, etapa, contato) ou enviou mensagem pela conversa do lead. Atividades automáticas do sistema não contam." },
  { key: "pendingReply", label: "Conversas pendentes", unit: "count", kind: "now", description: "Conversas abertas da pessoa em que o cliente escreveu por último nos últimos 7 dias e espera resposta. Não contam lead matriculado, ganho ou perdido, aluno, nem mensagem que encerra o assunto (ok, obrigado, figurinha)." },
  { key: "inProgress", label: "Atendimentos em andamento", unit: "count", kind: "now", description: "Conversas com status Atendendo atribuídas à pessoa." },
  { key: "tasksOpen", label: "Tarefas abertas", unit: "count", kind: "now", description: "Tarefas da pessoa ainda não concluídas." },
  { key: "tasksOverdue", label: "Tarefas atrasadas", unit: "count", kind: "now", description: "Tarefas abertas com prazo anterior a agora." },
  { key: "tasksDone", label: "Tarefas concluídas", unit: "count", kind: "period", description: "Tarefas concluídas pela pessoa no período." },
  { key: "followUpsDue", label: "Follow-ups para hoje", unit: "count", kind: "now", description: "Leads da pessoa com próximo contato marcado para hoje ou antes." },
  { key: "proposalsSent", label: "Propostas enviadas", unit: "count", kind: "period", description: "Propostas criadas pela pessoa e enviadas no período." },
  { key: "proposalsViewed", label: "Propostas vistas", unit: "count", kind: "period", description: "Propostas da pessoa abertas pelo lead no período." },
  { key: "enrollments", label: "Matrículas confirmadas", unit: "count", kind: "period", description: "Leads da pessoa que passaram para matriculado (wonAt) no período. É a mesma regra das Metas." },
  { key: "firstContactMinutes", label: "Tempo até o 1º contato", unit: "minutes", kind: "period", description: "Média, só em horário comercial, entre o cadastro do lead e o primeiro contato, dos leads do período que a pessoa atende. Ideal: até 15 minutos." },
  { key: "replyMinutes", label: "Tempo de resposta", unit: "minutes", kind: "period", description: "Média, só em horário comercial, entre cada vez que o cliente escreveu e a primeira resposta de uma pessoa da equipe, nas conversas da pessoa. Conta a resposta pelo sistema e pelo celular do número QR; a IA e as mensagens automáticas não contam." },
  { key: "answeredRate", label: "Taxa de resposta", unit: "percent", kind: "period", description: "Das vezes em que o cliente escreveu no período, nas conversas da pessoa, quantas tiveram resposta de alguém da equipe em até 24 horas." },
  { key: "newLeads", label: "Leads novos", unit: "count", kind: "period", description: "Leads da pessoa que chegaram no período (primeira mensagem do lead, ou o cadastro). A carteira importada não conta." },
  { key: "feePaid", label: "Taxa de matrícula paga", unit: "money", kind: "period", description: "Soma das taxas de matrícula pagas no período (data do pagamento), pelo valor pago, nos leads da pessoa. Cobrança em aberto ou cancelada não conta." },
  { key: "monthlyContracted", label: "Mensalidade contratada", unit: "money", kind: "period", description: "Soma da 1ª mensalidade de cada matrícula do período: a da última proposta aceita ou enviada do curso. Sem proposta, a mensalidade do curso (estimada)." },
  { key: "conversion", label: "Taxa de conversão", unit: "percent", kind: "period", description: "Matrículas confirmadas ÷ leads trabalhados no período." }
];

export const KPI_KEYS = KPI_DEFINITIONS.map(k => k.key);
