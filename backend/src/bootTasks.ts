import { AppRole, startsSessionsAndWorkers } from "./config/appRole";

// The sessions and background tasks that only ONE instance may run (the one with the leader lock, see helpers/SingleInstance.ts), in the order they have
// always been started. server.ts gives the function of each name. In the "api" container (APP_ROLE=api) none of them starts: that container only serves the
// API and the screens, and the "whatsapp" container runs this whole list. A name is never in both: no task is ever duplicated.
export const LEADER_TASKS = [
  "StartAllWhatsAppsSessions",
  "startScheduler",
  "startMetaWebhookQueue",
  "startWebhookQueue",
  "startCampaignRunner",
  "startCrmReminders",
  "startCommercialFollowUp",
  "startResellerBilling",
  "startBudgetAlerts",
  "startOperationAlerts",
  "startLeadSlaAlert",
  "startHandoffSla",
  "startStaleRuns",
  "startAiReactivation",
  "startProcessEval",
  "startWhatsappWatchdog",
  "startChannelTokenRefresh",
  "startCloudHealth",
  "startPendingDigest",
  "startWeeklyCoaching",
  "startConsultantReview",
  "startTutoringAudit",
  "startRiskTasks",
  "startConversationReading",
  "startDataRetention",
  "startHumanTranscription",
  "startFollowUpAlert",
  "startProfilePicSync",
  "startPhoneNamesSync",
  "startAckReconciler",
  "startUnreadReconciler",
  "startPaymentPoller",
  "startMetaConversions",
  "startOnboardingSla",
  "startTaskSweep",
  "startChatbotReminder",
  "startFlowRunner",
  "startOutboundWorker",
  "startCadences",
  "startFlowSchedules",
  "startKbEmbeddings",
  "startStageAutomations",
  // ESP-021 2C: the spaced queue of the slips on the QR numbers of the tutors
  "startBilletQrQueue",
  // ESP-024 part E: the alert of the second factor for the windows of collection in the SIAA
  "startBilletCollectAlerts",
  // the daily routine of the team (Configurações > Rotina e tarefas padrão)
  "startDailyRoutine",
  "startWeeklyReport",
  // Publicações: the scheduled posts of the social networks (docs/PUBLICACOES.md)
  "startPostPublisher",
  // Onda 4: the chance of enrollment of the open leads, once a day (CrmServices/WinModel)
  "startWinModel",
  // "Encerrar quando a pessoa some": the agent asks once and then ends the attendance (workers/AiIdleClose)
  "startAiIdleClose",
  // IA fora do ar: while the AI is out of service, one minimal check every 5 minutes; when it answers, the conversations go back (AiServices/Outage)
  "startAiOutageCheck"
] as const;

export type LeaderTask = typeof LEADER_TASKS[number];

// starts, in order, what the role runs; returns the names started (the tests compare this list)
export const runLeaderTasks = (role: AppRole, table: Record<LeaderTask, () => unknown>): LeaderTask[] => {
  if (!startsSessionsAndWorkers(role)) return [];
  LEADER_TASKS.forEach(name => { table[name](); });
  return [...LEADER_TASKS];
};
