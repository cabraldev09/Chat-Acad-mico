import { QueryInterface, DataTypes } from "sequelize";

// G-02 (Auditor, ponto A): the PDF of a slip goes N days after max(due date, last send, last file saved). The moment the file was saved
// (imported, attached to a charge or to the row of a student); the slips that already have a file take the moment of their last change.
// The ceiling counts from it too (pdfSavedAt + 60 + N). A slip whose PDF was erased gets a new one only by the administrator, who reopens it:
// who and when stay recorded (pdfReopenedBy, pdfReopenedAt).
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("Billets", "pdfSavedAt", { type: DataTypes.DATE, allowNull: true });
    await q.addColumn("Billets", "pdfReopenedBy", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" });
    await q.addColumn("Billets", "pdfReopenedAt", { type: DataTypes.DATE, allowNull: true });
    await q.sequelize.query(`UPDATE "Billets" SET "pdfSavedAt" = "updatedAt" WHERE "filePath" IS NOT NULL AND "purgedAt" IS NULL`);
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("Billets", "pdfReopenedAt");
    await q.removeColumn("Billets", "pdfReopenedBy");
    await q.removeColumn("Billets", "pdfSavedAt");
  }
};
