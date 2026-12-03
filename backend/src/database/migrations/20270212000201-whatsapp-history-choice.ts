import { QueryInterface, DataTypes } from "sequelize";

// ESP-016: the history of each WhatsApp number by QR Code is a choice of that number (before, one global rule copied the last 90 days of every
// phone on connecting): "only new messages" or the last 7/30/90 days, and whether the AI reads what was copied. Who chose and when.
// The numbers that already exist keep doing what they do today: the history of the days set in Conexões (whatsapp_copy_days, 90 by default)
// and the AI reading it (the administrator's switch of the readings still decides, as today). A number created from now on brings nothing
// old until somebody chooses. Every choice is kept in WhatsappHistoryChoices (who, when, what).
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("Whatsapps", "historyMode", { type: DataTypes.STRING(10), allowNull: true });
    await q.addColumn("Whatsapps", "historyDays", { type: DataTypes.INTEGER, allowNull: true });
    await q.addColumn("Whatsapps", "historyAiReading", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
    await q.addColumn("Whatsapps", "historyChoiceBy", { type: DataTypes.INTEGER, allowNull: true });
    await q.addColumn("Whatsapps", "historyChoiceAt", { type: DataTypes.DATE, allowNull: true });
    await q.createTable("WhatsappHistoryChoices", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      whatsappId: { type: DataTypes.INTEGER, allowNull: false },
      // null = the system (the numbers that existed before this choice)
      userId: { type: DataTypes.INTEGER, allowNull: true },
      mode: { type: DataTypes.STRING(10), allowNull: false },
      days: { type: DataTypes.INTEGER, allowNull: true },
      aiReading: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      // "conectar" (the first choice), "trazer" (the button "Trazer histórico" later), "alterar", "migracao"
      origin: { type: DataTypes.STRING(20), allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("WhatsappHistoryChoices", ["whatsappId", "createdAt"], { name: "whatsapp_history_choices_number" });

    const [rows]: any = await q.sequelize.query(`SELECT value FROM "Settings" WHERE key = 'whatsapp_copy_days' LIMIT 1`);
    const raw = Number(rows && rows[0] ? rows[0].value : 90);
    const days = Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 90;
    await q.sequelize.query(
      `UPDATE "Whatsapps" SET "historyMode" = 'days', "historyDays" = :days, "historyAiReading" = true, "historyChoiceAt" = NOW() WHERE "historyMode" IS NULL`,
      { replacements: { days } }
    );
    await q.sequelize.query(
      `INSERT INTO "WhatsappHistoryChoices" ("whatsappId", "userId", mode, days, "aiReading", origin, "createdAt", "updatedAt")
       SELECT id, NULL, 'days', :days, true, 'migracao', NOW(), NOW() FROM "Whatsapps"`,
      { replacements: { days } }
    );
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("WhatsappHistoryChoices");
    for (const column of ["historyChoiceAt", "historyChoiceBy", "historyAiReading", "historyDays", "historyMode"]) {
      // eslint-disable-next-line no-await-in-loop
      await q.removeColumn("Whatsapps", column);
    }
  }
};
