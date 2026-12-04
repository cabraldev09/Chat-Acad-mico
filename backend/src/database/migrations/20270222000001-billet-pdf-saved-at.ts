import { QueryInterface, DataTypes } from "sequelize";

// G-02 (Auditor, ponto A): the PDF of a slip goes N days after max(due date, last send, last file saved). The moment the file was saved
// (imported, attached to a charge or to the row of a student); the slips that already have a file take the moment of their last change.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("Billets", "pdfSavedAt", { type: DataTypes.DATE, allowNull: true });
    await q.sequelize.query(`UPDATE "Billets" SET "pdfSavedAt" = "updatedAt" WHERE "filePath" IS NOT NULL AND "purgedAt" IS NULL`);
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("Billets", "pdfSavedAt");
  }
};
