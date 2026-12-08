import { startBudgetAlerts } from "./workers/BudgetAlerts";
import { startAiOutageCheck } from "./services/AiServices/Outage";
import { startOperationAlerts } from "./workers/OperationAlerts";
import * as Sentry from "@sentry/node";
import { startCommercialFollowUp } from "./workers/CommercialFollowUp";
// ESP-018: the monthly invoices of the reseller's clients (off unless RESELLER_BILLING=on)
import { startResellerBilling } from "./services/ResellerServices/Billing";
import { createServer, Server } from "http";
import { startWebhookQueue } from "./services/WebhookServices/DispatchWebhook";
import { startUnreadReconciler } from "./workers/UnreadReconciler";
import gracefulShutdown from "http-graceful-shutdown";
import app from "./app";
import { initIO, useRemoteEmitter } from "./libs/socket";
import { roleInfo, servesPublicApi, startsSessionsAndWorkers } from "./config/appRole";
import { LeaderTask, runLeaderTasks } from "./bootTasks";
import { startInternalServer } from "./internal/InternalServer";
import { createEventSender } from "./internal/RemoteEmitter";
import { internalSecret } from "./internal/secret";
import { apiUrl } from "./internal/Bridge";
import { setLeader } from "./internal/state";
import { eventRoutes, sessionRoutes } from "./routes/internalRoutes";
import { logger } from "./utils/logger";
import { StartAllWhatsAppsSessions } from "./services/WbotServices/StartAllWhatsAppsSessions";
import { startScheduler } from "./workers/Scheduler";
import { startMetaWebhookQueue } from "./services/ChannelServices/MetaWebhookQueue";
import { startConsultantReview } from "./workers/ConsultantReview";
import { startTutoringAudit } from "./workers/TutoringAudit";
import { startRiskTasks } from "./workers/RiskTasks";
import { startWinModel } from "./workers/WinModel";
import { startAiIdleClose } from "./workers/AiIdleClose";
import { startConversationReading } from "./workers/ConversationReading";
import { startCampaignRunner } from "./workers/CampaignRunner";
import { startCrmReminders } from "./workers/CrmReminders";
import { startLeadSlaAlert } from "./workers/LeadSlaAlert";
import { startHandoffSla } from "./workers/HandoffSla";
import { startStaleRuns } from "./workers/StaleRuns";
import { startAiReactivation } from "./workers/AiReactivation";
import { startProcessEval } from "./services/AiServices/ProcessEval";
import { startWhatsappWatchdog } from "./workers/WhatsappWatchdog";
import { startChannelTokenRefresh } from "./workers/ChannelTokenRefresh";
import { startCloudHealth } from "./workers/CloudHealth";
import { startPendingDigest } from "./workers/PendingDigest";
import { startWeeklyCoaching } from "./workers/WeeklyCoaching";
import { startWeeklyReport } from "./workers/WeeklyReport";
import { startDataRetention } from "./workers/DataRetention";
import { startHumanTranscription } from "./workers/HumanTranscription";
import { startFollowUpAlert } from "./workers/FollowUpAlert";
import { startProfilePicSync } from "./workers/ProfilePicSync";
import { startPhoneNamesSync } from "./workers/PhoneNamesSync";
import { startAckReconciler } from "./workers/AckReconciler";
import { startPaymentPoller } from "./workers/PaymentPoller";
import { startMetaConversions } from "./workers/MetaConversions";
import { startOnboardingSla } from "./workers/OnboardingSla";
import { startTaskSweep } from "./workers/TaskSweep";
import { startChatbotReminder } from "./workers/ChatbotReminder";
import { startOutboundWorker } from "./workers/OutboundWorker";
import { startFlowRunner } from "./workers/FlowRunner";
import { startCadences } from "./workers/Cadences";
import { startFlowSchedules } from "./workers/FlowSchedules";
import { startKbEmbeddings } from "./workers/KbEmbeddings";
import { startStageAutomations } from "./workers/StageAutomations";
import { startBilletQrQueue } from "./services/BilletServices/QrQueue";
import { startBilletCollectAlerts } from "./workers/BilletCollectAlerts";
import { startDailyRoutine } from "./workers/DailyRoutine";
import { startPostPublisher } from "./workers/PostPublisher";
import { loadAppTz } from "./helpers/AppTime";
import { loadInstitution } from "./helpers/Institution";
import { companyIsCurrentOperation, loadCompany, mecRulesOn } from "./helpers/Company";
import { whenLeader } from "./helpers/SingleInstance";
import { ensureRls } from "./helpers/EnsureRls";
import sequelize from "./database";
import { persistAutomationTraces } from "./services/AutomationServices/AutomationTrace";

// APP_ROLE (config/appRole.ts): "all" (default) is the whole system in one process, as it always was; "api" serves only the API and the screens; "whatsapp"
// runs the QR sessions and the background tasks, with an internal server and no public one.
const { role, warnings, secretOk } = roleInfo();
warnings.forEach(w => logger.warn(w));
if (role === "whatsapp" && !secretOk) {
  logger.fatal("APP_ROLE=whatsapp needs INTERNAL_API_SECRET with at least 32 characters (the same value in the api container): not starting");
  process.exit(1);
}
if (role !== "all") logger.info(`Container role: ${role}`);
if (role !== "all" && process.env.SINGLE_INSTANCE_LOCK === "false") logger.warn("SINGLE_INSTANCE_LOCK=false with separate containers: nothing stops two containers from opening the same WhatsApp sessions");
// the whatsapp container has no socket.io: what it would tell the screens goes to the api container
if (role === "whatsapp") useRemoteEmitter(createEventSender({ baseUrl: apiUrl(), secret: internalSecret }));

const server: Server = servesPublicApi(role) ? createServer(app) : (startInternalServer(sessionRoutes));
if (servesPublicApi(role)) initIO(server);
// the api container also listens on the internal port (events of the whatsapp container); in the "all" role there is no internal server at all
if (role === "api") startInternalServer(eventRoutes);
// the functions of the sessions and tasks that only the leader runs (the names and the order are in bootTasks.ts)
const leaderTable: Record<LeaderTask, () => unknown> = {
  StartAllWhatsAppsSessions, startScheduler, startMetaWebhookQueue, startWebhookQueue, startCampaignRunner, startCrmReminders, startCommercialFollowUp,
  startResellerBilling, startBudgetAlerts, startOperationAlerts, startLeadSlaAlert, startHandoffSla, startStaleRuns, startAiReactivation, startProcessEval, startWhatsappWatchdog,
  startChannelTokenRefresh, startCloudHealth, startPendingDigest, startWeeklyCoaching, startConsultantReview, startTutoringAudit, startRiskTasks,
  startConversationReading, startDataRetention, startHumanTranscription, startFollowUpAlert, startProfilePicSync, startPhoneNamesSync, startAckReconciler,
  startUnreadReconciler, startPaymentPoller, startMetaConversions, startOnboardingSla, startTaskSweep, startChatbotReminder, startFlowRunner,
  startOutboundWorker, startCadences, startFlowSchedules, startKbEmbeddings, startStageAutomations, startBilletQrQueue, startBilletCollectAlerts, startDailyRoutine, startWeeklyReport, startPostPublisher, startWinModel, startAiOutageCheck,
  startAiIdleClose
};
const boot = async () => {
  if (role !== "whatsapp") await ensureRls();
  await loadAppTz();
  await loadCompany().catch(() => undefined);
  await loadInstitution().catch(() => undefined);
  await import("./services/CopilotServices/Settings").then(m => m.loadQuestionOrder()).catch(() => undefined);
  // "Ver o que o robô fez" is saved in the database too (it survives a restart)
  persistAutomationTraces(sequelize);
  // keys saved before they were sealed are sealed now (once)
  import("./helpers/SecretSettings").then(m => m.sealStoredKeys()).then(n => { if (n) logger.info(`API keys sealed at rest: ${n}`); }).catch(err => logger.warn(`Sealing the API keys failed: ${err}`));
  // was the pinned WhatsApp Web version (WWEBJS_WEB_VERSION) changed in this start? (the bell hint of a number that drops soon after)
  // (only where the sessions run: the process that sees the numbers drop must be the one that knows the version changed)
  if (startsSessionsAndWorkers(role)) import("./services/SystemServices/QrVersionAlert").then(m => m.recordWebVersion()).catch(() => undefined);
  // by sample, does every sealed secret still open with a key of this server? (a warning with counts only; the same check is a Prontidão item)
  import("./services/SystemServices/SealCheck").then(m => m.checkSealAtStart()).catch(() => undefined);
  if (servesPublicApi(role)) server.listen(process.env.PORT, () => logger.info(`Server started on port: ${process.env.PORT}`));
// Only one instance may own the WhatsApp sessions and the background workers (never the "api" container: it starts none of them)
if (startsSessionsAndWorkers(role)) whenLeader(() => {
  setLeader(true);
  runLeaderTasks(role, leaderTable);
  // the polos, goals and cities of the spreadsheet of the current operation are loaded once (only there: a new installation registers its own)
  if (companyIsCurrentOperation()) import("./services/GoalServices/SeedPoloGoals").then(async ({ seedPoloGoals, seedGoal20271 }) => { await seedPoloGoals(); await seedGoal20271(); }).catch(() => undefined)
    // the cities come after the polos exist
    .then(() => import("./services/PoloServices/SeedCoverage")).then(({ seedPoloCoverage }) => seedPoloCoverage()).catch(() => undefined);
  // the commercial matrices that come with the system, read once when the catalog is empty
  // and every stored matrix is read again once per version of the reader (internships, text told to the students)
  // (the matrices that come with the system are of the current operation: a new installation without its educational content does not get them)
  import("./analysis/Grades").then(async ({ importDefaultGradesIfEmpty, refreshGradesOnce }) => { if (mecRulesOn()) await importDefaultGradesIfEmpty(); await refreshGradesOnce(); }).catch(() => undefined);
  // the rules of the MEC (Portaria 378/2025) for the courses that have none, once per version
  import("./services/CommercialServices/MecDefaults").then(({ seedMecDefaults }) => seedMecDefaults()).catch(() => undefined);
  // the goals of the polos: what was typed as "Já realizado" is the total shown (once)
  import("./helpers/GoalTotals").then(({ migrateGoalTotals }) => migrateGoalTotals()).catch(() => undefined);
  // every person who already wrote to us becomes a lead too (idempotent; a contact the team only talked to stays a contact)
  import("./services/CrmServices/LeadCore")
    .then(({ backfillLeads }) => backfillLeads())
    .then(r => logger.info(`CRM backfill: ${r.created} new leads`))
    .catch(err => logger.warn(`CRM backfill failed: ${err}`));
});
};
boot().catch(err => { logger.fatal({ err }, "Startup checks failed"); process.exit(1); });
gracefulShutdown(server, {
  // Docker waits 60 s (stop_grace_period) before it kills the container
  timeout: 55000,
  onShutdown: async () => {
    try {
      // the "api" container has no browsers to close (and does not even load the library)
      if (startsSessionsAndWorkers(role) && String(process.env.WHATSAPP_PROVIDER || "wwebjs") === "wwebjs") {
        const { closeAllWwebjsClients } = await import("./providers/WhatsApp/Implementations/wwebjs");
        await closeAllWwebjsClients();
      }
      logger.info("WhatsApp sessions closed for the shutdown");
    } catch (err) {
      logger.warn(`Shutdown: the sessions did not close cleanly (${err})`);
    }
  }
});

// Exit after an uncaught exception: continuing could serve partially corrupted state.
// with SENTRY_DSN set (app.ts), the error also goes to Sentry, which warns by e-mail; it is flushed before the process exits
process.on("uncaughtException", err => {
  logger.fatal({ err }, "Uncaught exception");
  Sentry.captureException(err);
  Sentry.flush(2000).catch(() => undefined).finally(() => process.exit(1));
});
// a promise nobody waited for that failed must not take every WhatsApp session down (they take minutes to come back): it is logged
// loudly and the process keeps running
process.on("unhandledRejection", err => { logger.error({ err }, "Unhandled rejection"); Sentry.captureException(err); });
