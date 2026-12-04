import { QueryInterface, DataTypes } from "sequelize";

// ESP-021 2B (owner, 03/12: "deve ler quantos polos tem e selecionar quais irao enviar"): the cycle of a polo in a month keeps whether the
// polo was selected for the sending, by whom and when. Nothing is selected at first: a polo not selected imports nothing and sends nothing.
// The cycle also keeps its semester (AAAA/S): the relation of another semester is refused (it would rewrite the status of everybody).
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("BilletCycles", "selected", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
    await q.addColumn("BilletCycles", "selectedBy", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" });
    await q.addColumn("BilletCycles", "selectedAt", { type: DataTypes.DATE, allowNull: true });
    await q.addColumn("BilletCycles", "term", { type: DataTypes.STRING(6), allowNull: true });
    // the cycles that exist get the semester of their month (01–06 → /1, 07–12 → /2)
    await q.sequelize.query(`UPDATE "BilletCycles" SET "term" = substr("month", 1, 4) || '/' || CASE WHEN substr("month", 6, 2)::int <= 6 THEN '1' ELSE '2' END WHERE "term" IS NULL`);
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("BilletCycles", "term");
    await q.removeColumn("BilletCycles", "selectedAt");
    await q.removeColumn("BilletCycles", "selectedBy");
    await q.removeColumn("BilletCycles", "selected");
  }
};
