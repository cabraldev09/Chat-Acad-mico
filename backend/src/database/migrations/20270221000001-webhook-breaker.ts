import { QueryInterface, DataTypes } from "sequelize";

// The circuit breaker of the webhooks: failures in a row of a webhook and until when it is paused (20 failures in a row = 1 hour off).
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("Webhooks", "failStreak", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 });
    await q.addColumn("Webhooks", "pausedUntil", { type: DataTypes.DATE, allowNull: true });
  },
  // undoes only what was created above
  down: async (q: QueryInterface) => {
    await q.removeColumn("Webhooks", "pausedUntil");
    await q.removeColumn("Webhooks", "failStreak");
  }
};
