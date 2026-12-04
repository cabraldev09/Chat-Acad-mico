import { QueryInterface, DataTypes } from "sequelize";

// The card of the funnel (what each funnel shows on its cards) and the days a lead of a column may go without contact before it shows as
// cooling down. Both empty keep things as they were: the card of before and 3 days.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("LeadStages", "staleDays", { type: DataTypes.INTEGER, allowNull: true });
    await q.addColumn("Pipelines", "card", { type: DataTypes.JSONB, allowNull: true });
  },
  // undoes only what was created above
  down: async (q: QueryInterface) => {
    await q.removeColumn("Pipelines", "card");
    await q.removeColumn("LeadStages", "staleDays");
  }
};
