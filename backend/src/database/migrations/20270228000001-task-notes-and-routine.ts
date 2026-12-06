import { QueryInterface, DataTypes } from "sequelize";

// The note of a task (what the consultant wrote so as not to forget: shown on the card of the CRM and in the conversation) and the daily
// routine of the team: the management writes the tasks every person of a role, a polo or a list gets each day (TaskTemplates); the worker
// DailyRoutine creates them as tasks with no lead (kind "routine"). For that the lead of a task becomes optional: only relaxing NOT NULL,
// the copy of the API still running during the deploy keeps working (it always gives a lead).
module.exports = {
  up: async (q: QueryInterface) => {
    await q.sequelize.transaction(async transaction => {
      const o = { transaction };
      await q.addColumn("LeadTasks", "note", { type: DataTypes.TEXT, allowNull: true }, o);
      await q.sequelize.query(`ALTER TABLE "LeadTasks" ALTER COLUMN "leadId" DROP NOT NULL`, o);
      await q.createTable("TaskTemplates", {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        title: { type: DataTypes.STRING(160), allowNull: false },
        note: { type: DataTypes.TEXT, allowNull: true },
        type: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "outro" },
        priority: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "normal" },
        // the hour of the day it is due, "HH:MM" in the company time zone
        dueTime: { type: DataTypes.STRING(5), allowNull: false, defaultValue: "09:00" },
        // who gets it: the people of these roles (in these polos, when polos are given), these people, the people of these polos
        roles: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        userIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        poloIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
        active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false }
      }, o);
    });
  },
  // undoes only what was created above (the tasks with no lead, of the routine, go away before NOT NULL comes back)
  down: async (q: QueryInterface) => {
    await q.dropTable("TaskTemplates");
    await q.sequelize.query(`DELETE FROM "LeadTasks" WHERE "leadId" IS NULL`);
    await q.sequelize.query(`ALTER TABLE "LeadTasks" ALTER COLUMN "leadId" SET NOT NULL`);
    await q.removeColumn("LeadTasks", "note");
  }
};
