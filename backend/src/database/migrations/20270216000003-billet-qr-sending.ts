import { QueryInterface, DataTypes } from "sequelize";

// ESP-021 2C (owner, 04/12: "cada tutor envie com o seu numero ... e na api oficial se o polo tiver ... com o intervalo de tempo para evitar
// bloqueio"): the channel of the slips of each cycle (the QR number of the tutor of each student, or the official number of the polo), the
// queue of the sends kept in the database (never only in memory: a restart sends nothing extra), the state of each tutor's number for the
// slips (active or paused, the lease that makes one send at a time per number, the counters) and the mark of a slip in the conversation.
const ts = { createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false } };
const user = { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" };

module.exports = {
  up: async (q: QueryInterface) => {
    // qr_tutor (default) | oficial; who chose and when
    await q.addColumn("BilletCycles", "channel", { type: DataTypes.STRING(10), allowNull: false, defaultValue: "qr_tutor" });
    await q.addColumn("BilletCycles", "channelBy", user);
    await q.addColumn("BilletCycles", "channelAt", { type: DataTypes.DATE, allowNull: true });
    // who set the semester of the cycle by hand, and when (the semester stays the month's own when nobody sets it)
    await q.addColumn("BilletCycles", "termSetBy", user);
    await q.addColumn("BilletCycles", "termSetAt", { type: DataTypes.DATE, allowNull: true });

    // the number read from the phone when the QR connection opens, and since when (C-03): a new number pauses the slips of the connection,
    // and "talked before" counts only the messages received after this moment
    await q.addColumn("Whatsapps", "pairedNumber", { type: DataTypes.STRING(30), allowNull: true });
    await q.addColumn("Whatsapps", "pairedAt", { type: DataTypes.DATE, allowNull: true });

    // a slip in a conversation: the message points to its Billet (the PDF opens only by the authenticated route, never by a signed link)
    await q.addColumn("Messages", "financeBilletId", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" });
    await q.addIndex("Messages", ["financeBilletId"], { name: "messages_finance_billet", where: { financeBilletId: { [Symbol.for("ne") as any]: null } } as any }).catch(async () => {
      await q.sequelize.query(`CREATE INDEX IF NOT EXISTS "messages_finance_billet" ON "Messages" ("financeBilletId") WHERE "financeBilletId" IS NOT NULL`);
    });

    // the state of one QR number for the slips (only the slips: the normal attendance is not paused here)
    await q.createTable("BilletSenders", {
      whatsappId: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false, references: { model: "Whatsapps", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      // ativo | pausado
      state: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "ativo" },
      // falhas | logout | bloqueio | optout | sem_entrega | numero_trocado | disjuntor
      pauseReason: { type: DataTypes.STRING(20), allowNull: true },
      pausedAt: { type: DataTypes.DATE, allowNull: true },
      resumedBy: user,
      resumedAt: { type: DataTypes.DATE, allowNull: true },
      resumeNote: { type: DataTypes.STRING(200), allowNull: true },
      // the number the slips were approved for; a different pairedNumber on the connection pauses it (C-03)
      knownNumber: { type: DataTypes.STRING(30), allowNull: true },
      consecutiveFailures: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      lastSentAt: { type: DataTypes.DATE, allowNull: true },
      // the random gap is decided when a slip goes out and kept: a restart continues from here (no burst)
      nextAllowedAt: { type: DataTypes.DATE, allowNull: true },
      // one send at a time per number, between processes: a lease taken by an atomic UPDATE
      lockedUntil: { type: DataTypes.DATE, allowNull: true },
      lockedBy: { type: DataTypes.STRING(60), allowNull: true },
      ...ts
    });

    await q.createTable("BilletSends", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      batchId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "BilletBatches", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      billetId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      studentId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Students", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      poloId: { type: DataTypes.INTEGER, allowNull: false },
      // whatsapp (this PR: the QR number of the tutor) | email (Parte 3)
      channel: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "whatsapp" },
      tutorId: user,
      whatsappId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Whatsapps", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      contactId: { type: DataTypes.INTEGER, allowNull: true },
      // na_fila | enviando | enviado | entregue | lido | falhou | sem_canal | cancelado | nao_enviado
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "na_fila" },
      // a code, never a name or a number (e.g. "numero_desconectado", "opt_out", "prazo")
      reason: { type: DataTypes.STRING(40), allowNull: true },
      variant: { type: DataTypes.INTEGER, allowNull: true },
      providerMsgId: { type: DataTypes.STRING(200), allowNull: true },
      attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      nextAttemptAt: { type: DataTypes.DATE, allowNull: true },
      sendingAt: { type: DataTypes.DATE, allowNull: true },
      sentAt: { type: DataTypes.DATE, allowNull: true },
      deliveredAt: { type: DataTypes.DATE, allowNull: true },
      readAt: { type: DataTypes.DATE, allowNull: true },
      error: { type: DataTypes.STRING(60), allowNull: true },
      // R-03: "apagar para mim" on the tutor's phone, one try per moment (entregue, 24h, v7, desconectar), never in a loop
      tutorCopyTries: { type: DataTypes.JSONB, allowNull: true },
      tutorCopyRemovedAt: { type: DataTypes.DATE, allowNull: true },
      tutorCopyRemoveError: { type: DataTypes.STRING(60), allowNull: true },
      // the due date of the slip and the kind of the batch (the deadline of the queue: a monthly slip not sent by the end of day V is not sent)
      dueDate: { type: DataTypes.DATEONLY, allowNull: true },
      kind: { type: DataTypes.STRING(10), allowNull: true },
      // the student answered SAIR/PARAR after this slip (counts for the pause of the number)
      optOutAt: { type: DataTypes.DATE, allowNull: true },
      ...ts
    });
    await q.addIndex("BilletSends", ["batchId", "billetId", "channel"], { unique: true, name: "billet_sends_unique" });
    await q.addIndex("BilletSends", ["whatsappId", "status"], { name: "billet_sends_sender" });
    await q.addIndex("BilletSends", ["providerMsgId"], { name: "billet_sends_provider_msg" });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("BilletSends");
    await q.dropTable("BilletSenders");
    await q.sequelize.query(`DROP INDEX IF EXISTS "messages_finance_billet"`);
    await q.removeColumn("Messages", "financeBilletId");
    await q.removeColumn("Whatsapps", "pairedAt");
    await q.removeColumn("Whatsapps", "pairedNumber");
    await q.removeColumn("BilletCycles", "termSetAt");
    await q.removeColumn("BilletCycles", "termSetBy");
    await q.removeColumn("BilletCycles", "channelAt");
    await q.removeColumn("BilletCycles", "channelBy");
    await q.removeColumn("BilletCycles", "channel");
  }
};
