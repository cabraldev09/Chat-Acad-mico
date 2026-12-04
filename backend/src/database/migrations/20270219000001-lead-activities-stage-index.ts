import { QueryInterface } from "sequelize";

// Win-Loss by column (Estatísticas > Funil) reads the stage moves of a period: an index by kind and date keeps it quick on a big history.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addIndex("LeadActivities", ["type", "createdAt"], { name: "lead_activities_type_created" });
  },
  // undoes only what was created above
  down: async (q: QueryInterface) => {
    await q.removeIndex("LeadActivities", "lead_activities_type_created");
  }
};
