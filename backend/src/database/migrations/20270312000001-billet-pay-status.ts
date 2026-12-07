import { QueryInterface, DataTypes } from "sequelize";

// ESP-024 (PR 1a): the state of payment of a slip, its trail and the log of who opened its PDF. ADDITIVE: new columns with a safe default and
// new tables; nothing existing changes, and the slips of today are all "nao_verificado" (nobody has said they were paid: nothing is invented).
// payStatus: nao_verificado (default) | pago_informado (valid for 14 days) | pago (only with a recorded payment). "Vencido" is NOT kept: it is
// derived from the calendar (services/BilletServices/Status). The reversal removes only what is created here.
const user = { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" };
const ts = { createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false } };
const COLUMNS: Array<[string, any]> = [
  ["payStatus", { type: DataTypes.STRING(16), allowNull: false, defaultValue: "nao_verificado" }],
  ["paidAt", { type: DataTypes.DATEONLY, allowNull: true }],
  ["paidSource", { type: DataTypes.STRING(8), allowNull: true }],
  ["paidBy", user],
  ["paidNote", { type: DataTypes.STRING(300), allowNull: true }],
  ["paidInformedUntil", { type: DataTypes.DATE, allowNull: true }],
  ["canceledAt", { type: DataTypes.DATE, allowNull: true }],
  ["canceledBy", user],
  ["canceledReason", { type: DataTypes.STRING(300), allowNull: true }],
  ["holdAt", { type: DataTypes.DATE, allowNull: true }],
  ["holdBy", user],
  ["holdReason", { type: DataTypes.STRING(300), allowNull: true }],
  ["supersededById", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" }],
  ["replacesBilletId", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" }]
];

module.exports = {
  up: async (q: QueryInterface) => {
    for (const [name, def] of COLUMNS) await q.addColumn("Billets", name, def); // eslint-disable-line no-await-in-loop
    // the slips of today: not verified (the default already says it; this makes it explicit for any row the default did not reach)
    await q.sequelize.query(`UPDATE "Billets" SET "payStatus" = 'nao_verificado' WHERE "payStatus" IS NULL`);

    // one line for each change of a field of state: who (or which origin), why, when
    await q.createTable("BilletEvents", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      billetId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      // payStatus | canceledAt | holdAt | supersededById | claim | ...
      field: { type: DataTypes.STRING(24), allowNull: false },
      // ("from" and "to" are words of SQL: the columns are fromValue and toValue; the API says from and to)
      fromValue: { type: DataTypes.STRING(60), allowNull: true },
      toValue: { type: DataTypes.STRING(60), allowNull: true },
      actorId: user,
      // manual | planilha | tela | sistema
      origin: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "manual" },
      reason: { type: DataTypes.STRING(300), allowNull: true },
      at: { type: DataTypes.DATE, allowNull: false },
      ...ts
    });
    await q.addIndex("BilletEvents", ["billetId", "at"], { name: "billet_events_billet" });

    // the payment of a slip: ONE row per slip (the second payment of the same slip is ignored); an undone payment keeps its row, marked
    await q.createTable("BilletPayments", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      billetId: { type: DataTypes.INTEGER, allowNull: false, unique: true, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      paidAt: { type: DataTypes.DATEONLY, allowNull: false },
      amountCents: { type: DataTypes.INTEGER, allowNull: true },
      // manual | planilha | tela
      source: { type: DataTypes.STRING(8), allowNull: false },
      importedBy: user,
      importedAt: { type: DataTypes.DATE, allowNull: false },
      undoneAt: { type: DataTypes.DATE, allowNull: true },
      undoneBy: user,
      undoneReason: { type: DataTypes.STRING(300), allowNull: true },
      ...ts
    });

    // who opened (or was refused) the PDF of a slip, by which route (S-3). Ids only: no name, RGM, CPF or amount. Kept for 12 months.
    await q.createTable("BilletAccessLog", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      billetId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      userId: user,
      role: { type: DataTypes.STRING(16), allowNull: true },
      // items/pdf | messages/billet-pdf | ...
      route: { type: DataTypes.STRING(32), allowNull: false },
      // viewed | sent | refresh_requested | denied
      action: { type: DataTypes.STRING(20), allowNull: false },
      channel: { type: DataTypes.STRING(16), allowNull: true },
      at: { type: DataTypes.DATE, allowNull: false },
      ...ts
    });
    await q.addIndex("BilletAccessLog", ["billetId", "at"], { name: "billet_access_log_billet" });
    await q.addIndex("BilletAccessLog", ["at"], { name: "billet_access_log_at" });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("BilletAccessLog");
    await q.dropTable("BilletPayments");
    await q.dropTable("BilletEvents");
    for (const [name] of [...COLUMNS].reverse()) await q.removeColumn("Billets", name); // eslint-disable-line no-await-in-loop
  }
};
