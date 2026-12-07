import { QueryInterface, DataTypes } from "sequelize";

// ESP-024 PR 10 (S-10): the list of the RGMs of the active students without a PDF, exported as a spreadsheet by the administrator, is recorded:
// who, when, which polo and month, and how many RGMs. Never the RGMs themselves. Kept 12 months.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("BilletExportLogs", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      userId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      poloId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Polos", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      month: { type: DataTypes.STRING(7), allowNull: false },
      // what was exported: "sem_pdf" (the active students without a valid PDF)
      kind: { type: DataTypes.STRING(20), allowNull: false },
      rows: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("BilletExportLogs", ["createdAt"], { name: "billet_export_logs_created_idx" });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("BilletExportLogs");
  }
};
