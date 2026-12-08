import { QueryInterface, DataTypes } from "sequelize";

// Avisos gerais para os agentes de IA (docs/IA-E-CONVERSAS.md): texto curto, por polo (null = todos), com início e fim (no máximo 72 horas,
// conferido pelo serviço). Só uma tabela nova.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("AgentNotices", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      text: { type: DataTypes.STRING(500), allowNull: false },
      poloIds: { type: DataTypes.JSONB, allowNull: true },
      institutionId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Institutions", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      startsAt: { type: DataTypes.DATE, allowNull: false },
      endsAt: { type: DataTypes.DATE, allowNull: false },
      endedAt: { type: DataTypes.DATE, allowNull: true },
      endedBy: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      createdBy: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("AgentNotices", ["endsAt"], { name: "agent_notices_ends_at" });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("AgentNotices");
  }
};
