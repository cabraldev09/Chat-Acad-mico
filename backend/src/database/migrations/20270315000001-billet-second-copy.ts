import { QueryInterface, DataTypes } from "sequelize";

// ESP-024 PR 4b (F4): ONE current slip per student, kind and due date, guaranteed by the database (a partial unique index on the slips that are
// neither replaced by a 2nd copy nor canceled), and the requests of a new 2nd copy ("Pedir nova 2ª via").
// Before the index, a CHECK that LISTS (never erases) the current duplicates that already exist and FAILS the migration if there is any: they
// are solved by hand (cancel or replace one of them), and the migration runs again. Only ids are printed, never a name or an RGM.
// The reversal removes the new index and the table and puts the old unique index back (it fails while replaced slips exist).
module.exports = {
  up: async (q: QueryInterface) => {
    const [dups] = await q.sequelize.query(`
      SELECT "studentId", kind, "pdfDueDate", string_agg(id::text, ',' ORDER BY id) AS ids
        FROM "Billets"
       WHERE "supersededById" IS NULL AND "canceledAt" IS NULL AND "studentId" IS NOT NULL AND "pdfDueDate" IS NOT NULL
       GROUP BY "studentId", kind, "pdfDueDate" HAVING COUNT(*) > 1`);
    if ((dups as any[]).length) {
      const list = (dups as any[]).map(d => `boletos ${d.ids}`).join("; ");
      throw new Error(`ESP-024 4b: há boletos vigentes repetidos (mesmo aluno, tipo e vencimento): ${list}. Cancele ou substitua um de cada grupo e rode a migração de novo.`);
    }
    await q.sequelize.query(`CREATE UNIQUE INDEX billets_current_unique ON "Billets" ("studentId", kind, "pdfDueDate") WHERE "supersededById" IS NULL AND "canceledAt" IS NULL AND "studentId" IS NOT NULL AND "pdfDueDate" IS NOT NULL`);
    // the slip of a student, kind and month (ESP-021) stays unique, but only among the slips that are not replaced: the 2nd copy is a new row
    // of the same month, and the old one keeps its history
    await q.sequelize.query(`DROP INDEX IF EXISTS "billets_cycle_student_kind"`);
    await q.sequelize.query(`CREATE UNIQUE INDEX "billets_cycle_student_kind" ON "Billets" ("cycleId", "studentId", "kind") WHERE "studentId" IS NOT NULL AND "supersededById" IS NULL`);

    // the kind "segunda_via" (11 letters) did not fit the column (10)
    await q.changeColumn("BilletBatches", "kind", { type: DataTypes.STRING(16), allowNull: false });

    await q.createTable("BilletRefreshRequests", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      billetId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      requestedBy: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      // a short reason, never a CPF (checked by the service)
      reason: { type: DataTypes.STRING(300), allowNull: true },
      // pedido | coletado | conferido | cancelado
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "pedido" },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    // one open request per slip: a second click (or two people at once) does not make another
    await q.sequelize.query(`CREATE UNIQUE INDEX billet_refresh_open_unique ON "BilletRefreshRequests" ("billetId") WHERE status = 'pedido'`);
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("BilletRefreshRequests");
    // (fails while a batch "segunda_via" exists: it is history to keep)
    await q.changeColumn("BilletBatches", "kind", { type: DataTypes.STRING(10), allowNull: false });
    await q.sequelize.query(`DROP INDEX IF EXISTS billets_current_unique`);
    // back to one row per student, kind and month: it fails (and nothing is lost) while there are replaced slips; they are history to keep
    await q.sequelize.query(`DROP INDEX IF EXISTS "billets_cycle_student_kind"`);
    await q.sequelize.query(`CREATE UNIQUE INDEX "billets_cycle_student_kind" ON "Billets" ("cycleId", "studentId", "kind") WHERE "studentId" IS NOT NULL`);
  }
};
