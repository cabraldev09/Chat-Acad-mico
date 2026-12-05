import { QueryInterface } from "sequelize";

// The screen "Execuções" of a flow lists its runs, newest first (docs/IA-E-CONVERSAS.md, "Execuções do fluxo").
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS "chatflowruns_flow_created_idx" ON "ChatFlowRuns" ("flowId", "createdAt")`);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`DROP INDEX IF EXISTS "chatflowruns_flow_created_idx"`);
  }
};
