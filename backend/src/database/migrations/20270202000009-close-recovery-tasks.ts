import { QueryInterface } from "sequelize";

// Recuperação left the system (01/12): the tasks its answers created ("Responder: voltou pela campanha", the proposal of the offer) would
// stay open in Tarefas with nothing behind them. They are closed; the leads, their history and the closed tasks stay as they are.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`UPDATE "LeadTasks" SET "doneAt" = NOW(), "updatedAt" = NOW()
      WHERE "doneAt" IS NULL AND ("automationKey" LIKE 'recovery-reply-%' OR "automationKey" LIKE 'recovery-proposal-%')`);
  },
  down: async () => {
    // the tasks are not opened again (Recuperação has no screen)
  }
};
