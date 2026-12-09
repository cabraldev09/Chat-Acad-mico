import { QueryInterface, DataTypes } from "sequelize";

// Rodar automação à mão, webhook de entrada, motivo de perda com justificativa e etapa que exige tarefa concluída. Só colunas novas:
// - AutomationTriggers.hookTokenHash / hookTokenAt: o endereço secreto do gatilho "Webhook recebido" (só o hash SHA-256 do segredo fica guardado)
// - CrmListItems.requireNote: o motivo de perda que pede uma justificativa escrita
// - LeadStages.requiredTaskTypes: os tipos de tarefa que precisam estar concluídos antes de o lead entrar na etapa ("any" = qualquer tarefa)
module.exports = {
  up: async (q: QueryInterface) => {
    const triggers = (await q.describeTable("AutomationTriggers")) as any;
    if (!triggers.hookTokenHash) await q.addColumn("AutomationTriggers", "hookTokenHash", { type: DataTypes.STRING(64), allowNull: true });
    if (!triggers.hookTokenAt) await q.addColumn("AutomationTriggers", "hookTokenAt", { type: DataTypes.DATE, allowNull: true });
    const items = (await q.describeTable("CrmListItems")) as any;
    if (!items.requireNote) await q.addColumn("CrmListItems", "requireNote", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
    const stages = (await q.describeTable("LeadStages")) as any;
    if (!stages.requiredTaskTypes) await q.addColumn("LeadStages", "requiredTaskTypes", { type: DataTypes.JSONB, allowNull: false, defaultValue: [] });
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("AutomationTriggers", "hookTokenHash");
    await q.removeColumn("AutomationTriggers", "hookTokenAt");
    await q.removeColumn("CrmListItems", "requireNote");
    await q.removeColumn("LeadStages", "requiredTaskTypes");
  }
};
