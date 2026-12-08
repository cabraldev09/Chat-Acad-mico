import { QueryInterface, DataTypes } from "sequelize";

// "Limpar" in the bell: the person hides the notices already read. ADDITIVE: the row stays (record of what the system told whom), only
// clearedAt is filled; the bell and its count ignore the cleared ones.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("Notifications", "clearedAt", { type: DataTypes.DATE, allowNull: true });
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("Notifications", "clearedAt");
  }
};
