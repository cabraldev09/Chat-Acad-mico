import { QueryInterface } from "sequelize";

// The owner took the reading of the copied conversations out (01/12/2026): a switch that was turned on goes off. The default is off now
// (ReadingServices/Queue); the administrator can still turn it on in Integrações. Not undone.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`UPDATE "Settings" SET value = 'false', "updatedAt" = NOW() WHERE key = 'readings_enabled' AND value <> 'false'`);
  },
  down: async () => undefined
};
