import { QueryInterface, DataTypes } from "sequelize";

// Automations by stage (the "funil digital" of the big CRMs): each column of the funnel has its triggers. When a lead enters the
// column (or is created in it), right away or after some time still in it, the trigger does one thing: a task, an owner, a tag,
// another column, a flow, a note. The runs waiting for their time are kept so a restart does not lose them.
// Each column also gets a short guide ("o que fazer nesta etapa"), shown on the board, on the lead and to the commercial AI.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("StageAutomations", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      stageId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "LeadStages", key: "id" }, onDelete: "CASCADE", onUpdate: "CASCADE" },
      // "enter": every time a lead enters the column; "created": only a lead created already in it
      when: { type: DataTypes.STRING(16), allowNull: false, defaultValue: "enter" },
      // 0 = at once; more = after this time, only if the lead is still in the column
      delayMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      // { courseId, source, poloId }: all of the set ones must match
      conditions: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      action: { type: DataTypes.STRING(24), allowNull: false },
      params: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      runCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      lastRunAt: { type: DataTypes.DATE, allowNull: true },
      createdBy: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onDelete: "SET NULL", onUpdate: "CASCADE" },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("StageAutomations", ["stageId", "active"], { name: "stage_automations_stage_idx" });
    await q.createTable("StageAutomationRuns", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      automationId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "StageAutomations", key: "id" }, onDelete: "CASCADE", onUpdate: "CASCADE" },
      leadId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Leads", key: "id" }, onDelete: "CASCADE", onUpdate: "CASCADE" },
      dueAt: { type: DataTypes.DATE, allowNull: false },
      // pending, done, skipped, failed
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "pending" },
      note: { type: DataTypes.STRING(200), allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("StageAutomationRuns", ["status", "dueAt"], { name: "stage_automation_runs_due_idx" });
    // one run waiting per trigger and lead: entering the column twice does not double the task
    await q.addIndex("StageAutomationRuns", ["automationId", "leadId"], { name: "stage_automation_runs_pending_uq", unique: true, where: { status: "pending" } });
    await q.addColumn("LeadStages", "guide", { type: DataTypes.TEXT, allowNull: true });
  },
  // undoes only what was created above
  down: async (q: QueryInterface) => {
    await q.removeColumn("LeadStages", "guide");
    await q.dropTable("StageAutomationRuns");
    await q.dropTable("StageAutomations");
  }
};
