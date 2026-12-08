import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { LEADER_TASKS, runLeaderTasks } from "../../src/bootTasks";

// What server.ts started under the leader lock BEFORE the separation of the containers, in this order (copied from the old server.ts),
// plus the monthly invoices of the reseller (ESP-018), which that server.ts also started right after the commercial follow-up.
// Added after it, at the end: the publisher of the scheduled posts (Publicações, docs/PUBLICACOES.md).
const TODAY = [
  "StartAllWhatsAppsSessions", "startScheduler", "startMetaWebhookQueue", "startWebhookQueue", "startCampaignRunner", "startCrmReminders",
  "startCommercialFollowUp", "startResellerBilling", "startBudgetAlerts", "startOperationAlerts", "startLeadSlaAlert", "startHandoffSla", "startStaleRuns", "startAiReactivation",
  "startProcessEval", "startWhatsappWatchdog", "startChannelTokenRefresh", "startCloudHealth", "startPendingDigest", "startWeeklyCoaching",
  "startConsultantReview", "startTutoringAudit", "startRiskTasks", "startConversationReading", "startDataRetention", "startHumanTranscription",
  "startFollowUpAlert", "startProfilePicSync", "startPhoneNamesSync", "startAckReconciler", "startUnreadReconciler", "startPaymentPoller",
  "startMetaConversions", "startOnboardingSla", "startTaskSweep", "startChatbotReminder", "startFlowRunner", "startOutboundWorker", "startCadences",
  "startFlowSchedules", "startKbEmbeddings", "startStageAutomations", "startBilletQrQueue", "startBilletCollectAlerts", "startDailyRoutine",
  // the weekly report of the results to the management (CRM-E)
  "startWeeklyReport",
  "startPostPublisher",
  // the chance of enrollment, once a day (onda 4)
  "startWinModel",
  // the agent asks once and ends the attendance of a person who went quiet (Configurações do agente)
  "startAiIdleClose",
  // IA fora do ar: the check every 5 minutes while the AI is out of service
  "startAiOutageCheck"
];

const recorder = () => {
  const started: string[] = [];
  const table = Object.fromEntries(LEADER_TASKS.map(name => [name, () => { started.push(name); }])) as Record<(typeof LEADER_TASKS)[number], () => unknown>;
  return { started, table };
};

describe("o que cada papel inicia sob a trava de líder", () => {
  it("a lista é exatamente a de antes, na mesma ordem, sem repetir nenhuma", () => {
    expect([...LEADER_TASKS]).toEqual(TODAY);
    expect(new Set(LEADER_TASKS).size).toBe(LEADER_TASKS.length);
  });

  it("all inicia tudo, na ordem de hoje (inclusive as sessões do WhatsApp)", () => {
    const { started, table } = recorder();
    expect(runLeaderTasks("all", table)).toEqual(TODAY);
    expect(started).toEqual(TODAY);
  });

  it("whatsapp inicia tudo também, uma vez cada (as tarefas moram em um só contêiner)", () => {
    const { started, table } = recorder();
    runLeaderTasks("whatsapp", table);
    expect(started).toEqual(TODAY);
  });

  it("api não inicia nenhuma sessão QR nem tarefa de fundo", () => {
    const { started, table } = recorder();
    expect(runLeaderTasks("api", table)).toEqual([]);
    expect(started).toEqual([]);
  });

  it("api e whatsapp juntos cobrem a lista sem repetir: nenhuma tarefa roda nos dois", () => {
    const a = recorder();
    const b = recorder();
    runLeaderTasks("api", a.table);
    runLeaderTasks("whatsapp", b.table);
    const both = [...a.started, ...b.started];
    expect(both).toEqual(TODAY);
    expect(new Set(both).size).toBe(both.length);
  });
});

describe("server.ts usa a lista", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/server.ts"), "utf8");

  it("cada nome tem a sua função na tabela e a tabela só roda dentro da trava de líder, nunca no papel api", () => {
    const table = source.slice(source.indexOf("const leaderTable"), source.indexOf("const boot"));
    LEADER_TASKS.forEach(name => expect(table).toMatch(new RegExp(`\\b${name}\\b`)));
    expect(source).toMatch(/if \(startsSessionsAndWorkers\(role\)\) whenLeader\(/);
    expect(source).toMatch(/runLeaderTasks\(role, leaderTable\)/);
    // the tasks are not started anywhere else
    expect(source.match(/runLeaderTasks\(/g)).toHaveLength(1);
    LEADER_TASKS.forEach(name => expect((source.match(new RegExp(`\\b${name}\\(`, "g")) || []).length).toBe(0));
  });

  it("o servidor interno só existe nos papéis separados: no all não há porta interna", () => {
    expect(source).toMatch(/if \(role === "api"\) startInternalServer\(eventRoutes\)/);
    expect(source).toMatch(/servesPublicApi\(role\) \? createServer\(app\) : \(startInternalServer\(sessionRoutes\)\)/);
  });
});
