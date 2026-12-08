import { QueryInterface, DataTypes } from "sequelize";

// The one rule for the AIs that move leads (CrmServices/StageJudge): what the facts do not prove becomes a suggestion a person confirms
// (lose the lead, "no answer", go back, leave a column a person owns, a step further than proven, not a lead). One pending suggestion per
// lead, guaranteed by the database. Only a new table: nothing existing changes.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("StageSuggestions", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      leadId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Leads", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      // move | not_lead
      kind: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "move" },
      fromStageId: { type: DataTypes.INTEGER, allowNull: true },
      toStageId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "LeadStages", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      toKey: { type: DataTypes.STRING(40), allowNull: true },
      lostReason: { type: DataTypes.STRING(120), allowNull: true },
      // leitura | acompanhamento | agente | repasse | parado | ferramenta
      source: { type: DataTypes.STRING(20), allowNull: false },
      reason: { type: DataTypes.STRING(300), allowNull: true },
      evidence: { type: DataTypes.STRING(300), allowNull: true },
      certainty: { type: DataTypes.STRING(8), allowNull: true },
      // pending | accepted | dismissed | obsolete
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "pending" },
      decidedBy: { type: DataTypes.INTEGER, allowNull: true },
      decidedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.sequelize.query(`CREATE UNIQUE INDEX stage_suggestions_pending_unique ON "StageSuggestions" ("leadId") WHERE status = 'pending'`);
    await q.sequelize.query(`CREATE INDEX stage_suggestions_status ON "StageSuggestions" (status, "createdAt")`);
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("StageSuggestions");
  }
};
