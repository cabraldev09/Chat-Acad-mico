import { QueryInterface, DataTypes } from "sequelize";

// "Planos e preços" of the resale (the owner's request, 07/12): the values the owner saves, in the database of the operation, and who changed
// what. ADDITIVE: two new tables, empty; while nothing is saved the values of the code (the table of the site) are in force.
const user = { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" };
const ts = { createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false } };
const money = { type: DataTypes.INTEGER, allowNull: true };
const limit = { type: DataTypes.INTEGER, allowNull: true };

module.exports = {
  up: async (q: QueryInterface) => {
    // null = "sob medida" (only the plan "gestao" accepts it)
    await q.createTable("ResellerPlans", {
      planId: { type: DataTypes.STRING(16), primaryKey: true, allowNull: false },
      monthlyCents: money, setupCents: money, extraUserCents: money,
      users: limit, polos: limit, qr: limit, official: limit, aiCredits: limit,
      updatedBy: user,
      ...ts
    });
    await q.createTable("ResellerPlanLogs", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      planId: { type: DataTypes.STRING(16), allowNull: false },
      field: { type: DataTypes.STRING(16), allowNull: false },
      fromValue: { type: DataTypes.STRING(24), allowNull: true },
      toValue: { type: DataTypes.STRING(24), allowNull: true },
      actorId: user,
      ...ts
    });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("ResellerPlanLogs");
    await q.dropTable("ResellerPlans");
  }
};
