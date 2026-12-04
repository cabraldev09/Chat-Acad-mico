import { QueryInterface, DataTypes, QueryTypes } from "sequelize";

// More than one funnel (as the pipelines of the big CRMs): Graduação, Pós-graduação, Técnico, Rematrícula... Each funnel has its own
// columns; a lead is in one funnel at a time. Every column and every lead of today go to the funnel "Graduação", the default one, so
// nothing changes for an installation that never creates a second funnel.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("Pipelines", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      name: { type: DataTypes.STRING(60), allowNull: false },
      position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      isDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      // the levels of course that send a new lead to this funnel (Course.level or the level the lead asked for)
      courseLevels: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addColumn("LeadStages", "pipelineId", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Pipelines", key: "id" }, onDelete: "RESTRICT", onUpdate: "CASCADE" });
    await q.addColumn("Leads", "pipelineId", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Pipelines", key: "id" }, onDelete: "SET NULL", onUpdate: "CASCADE" });
    const now = new Date();
    await q.bulkInsert("Pipelines", [{ name: "Graduação", position: 0, active: true, isDefault: true, courseLevels: JSON.stringify([]), createdAt: now, updatedAt: now }]);
    const [row] = (await q.sequelize.query(`SELECT id FROM "Pipelines" WHERE "isDefault" = true ORDER BY id LIMIT 1`, { type: QueryTypes.SELECT })) as any[];
    await q.sequelize.query(`UPDATE "LeadStages" SET "pipelineId" = :id WHERE "pipelineId" IS NULL`, { replacements: { id: row.id } });
    await q.sequelize.query(`UPDATE "Leads" SET "pipelineId" = :id WHERE "pipelineId" IS NULL`, { replacements: { id: row.id } });
    await q.addIndex("LeadStages", ["pipelineId", "position"], { name: "lead_stages_pipeline_position" });
    await q.addIndex("Leads", ["pipelineId"], { name: "leads_pipeline_idx" });
  },
  // undoes only what was created above
  down: async (q: QueryInterface) => {
    await q.removeColumn("Leads", "pipelineId");
    await q.removeColumn("LeadStages", "pipelineId");
    await q.dropTable("Pipelines");
  }
};
