import { Op } from "sequelize";

import User from "../../models/User";

// The bell's settings ("Avisos"): the person silences the kinds of notice they do not want to see. An urgent notice always shows, whatever
// was silenced. The notices of a silenced kind are still created (nothing is lost), but they stay out of the list, out of the count and
// are not pushed to the bell. Stored in the person's own preferences (User.preferences, key `noticesMuted`).

// the kinds the system creates (grep `kind:` in notify/notifyManagers), with the name the person reads
export const NOTICE_KINDS: Record<string, string> = {
  ai_handoff: "Leads encaminhados pela IA",
  analysis_done: "Análises acadêmicas prontas",
  api_duplicate: "Integração enviou pessoa de outro polo",
  billet_batch: "Lotes de boletos para aprovar",
  billet_desk: "Pedidos de boleto da secretaria",
  billet_pay: "Baixas de boleto",
  billet_sender_paused: "Envio de boletos pausado",
  billet_siaa: "Acesso ao SIAA",
  billet_siaa_mail: "E-mails do SIAA",
  billet_siaa_window: "Janela de coleta do SIAA",
  budget: "Limites de gasto",
  connection_down: "Conexão fora do ar",
  connection_health: "Saúde das conexões",
  connection_safety: "Proteção das conexões",
  connection_watchdog: "Conexões que pararam de responder",
  enrollment_form: "Fichas de matrícula enviadas",
  flow_lead: "Leads vindos das automações",
  flow_notice: "Avisos das automações",
  instagram_moderation: "Comentários do Instagram",
  lead_hot: "Lead quente (proposta aberta de novo, ficha parada)",
  stage_suggestion: "Sugestões da IA para mudar a etapa do lead",
  lead_merge: "Pedidos para juntar leads",
  meta_webhook: "Webhook da Meta",
  note_mention: "Menções em notas",
  onboarding_late: "Ambientação atrasada",
  onboarding_unassigned: "Alunos sem tutor",
  openbot: "Avisos do OpenBot",
  operation: "Operação do sistema",
  payment_paid: "Taxas de matrícula pagas",
  post_failed: "Publicações que não saíram",
  post_no_id: "Publicações sem o link da rede",
  proposal_viewed: "Propostas abertas",
  qr_auto_cap: "Limite de envios automáticos",
  queue_lead: "Leads esperando na fila",
  reseller_late: "Faturas da revenda atrasadas",
  reseller_suspend: "Suspensão da revenda",
  safety_paused: "Envios pausados no número",
  send_release: "Liberação de envios",
  sla_breached: "Prazo de resposta excedido",
  sla_escalated: "Prazo de resposta escalado",
  sla_forgotten: "Conversas esquecidas",
  sla_soon: "Prazo de resposta perto do fim",
  task_assigned: "Tarefas novas",
  task_soon: "Tarefas perto do horário",
  training: "Treinamentos sugeridos",
  tutoria: "Respostas de alunos à tutoria",
  tutoring_issue: "Dificuldades dos alunos",
  unassigned: "Conversas e tarefas sem responsável",
  webhook_paused: "Webhooks pausados",
  weekly_coaching: "Resumo semanal de desempenho",
  weekly_report: "Relatório semanal"
};

export const noticeKindLabel = (kind: string): string => NOTICE_KINDS[kind] || "Outros avisos do sistema";

const parse = (raw: string | null | undefined): Record<string, any> => {
  try {
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === "object" ? v : {};
  } catch (e) {
    return {};
  }
};

// short known-looking kinds only, no repeats, at most 80 (a stored value never grows without limit)
export const cleanMuted = (input: any): string[] =>
  Array.isArray(input) ? ([...new Set(input.filter((k: any) => typeof k === "string" && /^[a-z0-9_]{1,40}$/.test(k)))].slice(0, 80) as string[]) : [];

export const mutedKindsOf = (preferences: string | null | undefined): string[] => cleanMuted(parse(preferences).noticesMuted);

export const mutedKindsOfUser = async (userId: number): Promise<string[]> => {
  const user = await User.findByPk(userId, { attributes: ["id", "preferences"] });
  return user ? mutedKindsOf(user.preferences) : [];
};

// saves the person's silenced kinds and returns them as stored
export const setMutedKinds = async (userId: number, kinds: unknown): Promise<string[]> => {
  const user = await User.findByPk(userId, { attributes: ["id", "preferences"] });
  if (!user) return [];
  const current = parse(user.preferences);
  current.noticesMuted = cleanMuted(kinds);
  await user.update({ preferences: JSON.stringify(current) } as any);
  return current.noticesMuted;
};

// does the bell show this notice to a person who silenced these kinds?
export const isShown = (n: { kind: string; level?: string | null; clearedAt?: Date | string | null }, muted: string[]): boolean =>
  !n.clearedAt && (n.level === "urgent" || !muted.includes(n.kind));

// the same rule as isShown, as the `where` of the bell's list and count
export const shownWhere = (userId: number, muted: string[]): any => ({
  userId,
  clearedAt: { [Op.is]: null },
  ...(muted.length ? { [Op.or]: [{ kind: { [Op.notIn]: muted } }, { level: "urgent" }] } : {})
});
