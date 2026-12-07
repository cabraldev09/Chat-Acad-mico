import { QueryInterface, DataTypes } from "sequelize";

// ESP-024 PR 4a (S-2): the SHA-256 of the PDF the approver saw, kept on each item of the batch at the approval. A slip whose PDF is different
// now (a new PDF attached after the approval, e.g. the reopening of #337) is not valid: it waits for a new approval.
// Backfill, FAIL CLOSED: only the items of a batch already approved whose file was saved BEFORE the decision (and not reopened after it) get the
// SHA of today; any other item stays empty, which counts as "aguardando o aprovador". Nothing else changes; the reversal removes only the column.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("BilletBatchItems", "approvedSha256", { type: DataTypes.STRING(64), allowNull: true });
    await q.sequelize.query(`
      UPDATE "BilletBatchItems" i SET "approvedSha256" = b."fileSha256"
        FROM "BilletBatches" bb, "Billets" b
       WHERE bb.id = i."batchId" AND b.id = i."billetId"
         AND bb.status IN ('aprovado', 'enviando', 'concluido') AND bb."decidedAt" IS NOT NULL
         AND b."fileSha256" IS NOT NULL
         AND COALESCE(b."pdfSavedAt", b."createdAt") <= bb."decidedAt"
         AND (b."pdfReopenedAt" IS NULL OR b."pdfReopenedAt" <= bb."decidedAt")`);
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("BilletBatchItems", "approvedSha256");
  }
};
