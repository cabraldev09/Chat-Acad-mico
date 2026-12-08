import { QueryInterface, DataTypes } from "sequelize";

// Onda 4, item 5: the automatic follow-up ("Retorno automático"). One row per run of the sequence on a lead: where it is (the next step
// and when it is due) and how it ended (the lead answered, a person took over, the lead was won or lost, asked to stop, or the steps ran
// out). Only one active run per lead, guaranteed by the database. Only a new table: nothing existing changes.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("LeadPilots", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      leadId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Leads", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      ticketId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Tickets", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      // the next step to send (0 = the first); equal to the number of steps = waiting to finish
      step: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      // active | replied | done | stopped
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "active" },
      stopReason: { type: DataTypes.STRING(40), allowNull: true },
      nextDueAt: { type: DataTypes.DATE, allowNull: true },
      lastSentAt: { type: DataTypes.DATE, allowNull: true },
      startedAt: { type: DataTypes.DATE, allowNull: false },
      endedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.sequelize.query(`CREATE UNIQUE INDEX lead_pilots_active_unique ON "LeadPilots" ("leadId") WHERE status = 'active'`);
    await q.sequelize.query(`CREATE INDEX lead_pilots_due ON "LeadPilots" ("nextDueAt") WHERE status = 'active'`);
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("LeadPilots");
  }
};
