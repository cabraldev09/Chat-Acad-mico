import { QueryInterface, DataTypes } from "sequelize";

// ESP-024 PR 3b (parte E): the windows of the collection of the slips in the SIAA (the administrator agrees on them with the owner) and the
// record of every alert sent to the approvers for the second factor. Nothing here touches the SIAA, a slip or a student: the CRM only
// asks the approver to approve the access in the authenticator of the phone. No personal data of a student is kept.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("BilletCollectWindows", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      poloId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Polos", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      startsAt: { type: DataTypes.DATE, allowNull: false },
      endsAt: { type: DataTypes.DATE, allowNull: false },
      // agendada | aguardando_aprovacao | aprovada | concluida | adiada | expirada | cancelada
      status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: "agendada" },
      statusNote: { type: DataTypes.STRING(80), allowNull: true },
      // who created it (S-9): the id and the name as they were (the name stays if the account is deleted)
      createdBy: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      createdByName: { type: DataTypes.STRING(120), allowNull: false, defaultValue: "" },
      // how many alerts went out (at most billets_siaa_alert_max), when the last one did, and which one waits for its hour (7h to 21h)
      alertCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      lastAlertAt: { type: DataTypes.DATE, allowNull: true },
      pendingKind: { type: DataTypes.STRING(16), allowNull: true },
      // the alerts are repeated while nobody approved; after the approval expires on its own they are not
      resend: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      // the last sign of the agent or of the administrator ("sessão iniciada"): the approval lasts billets_siaa_session_ttl_min from it
      lastSignalAt: { type: DataTypes.DATE, allowNull: true },
      approvedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("BilletCollectWindows", ["poloId", "status"], { name: "billet_collect_windows_polo_status_idx" });
    await q.createTable("BilletAlertLogs", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      windowId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "BilletCollectWindows", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      // janela_proxima | sessao_caiu | reenvio
      kind: { type: DataTypes.STRING(16), allowNull: false },
      // sino | email
      channel: { type: DataTypes.STRING(8), allowNull: false },
      // the id of the user ("usuário 7") or "aprovador nº 2": never the e-mail
      recipient: { type: DataTypes.STRING(40), allowNull: false },
      sentAt: { type: DataTypes.DATE, allowNull: false },
      // entregue | falhou | sem_conta
      result: { type: DataTypes.STRING(12), allowNull: false },
      outcome: { type: DataTypes.STRING(120), allowNull: true },
      // who created the window, as it was when the alert went out (S-9)
      createdBy: { type: DataTypes.INTEGER, allowNull: true },
      createdByName: { type: DataTypes.STRING(120), allowNull: false, defaultValue: "" },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("BilletAlertLogs", ["windowId"], { name: "billet_alert_logs_window_idx" });
    await q.addIndex("BilletAlertLogs", ["sentAt"], { name: "billet_alert_logs_sent_idx" });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("BilletAlertLogs");
    await q.dropTable("BilletCollectWindows");
  }
};
