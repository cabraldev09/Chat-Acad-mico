import { QueryInterface, DataTypes } from "sequelize";

// Ferramentas da conversa: o código do erro da Meta na mensagem que falhou (explicado em português na bolha), o contato bloqueado
// (quando e por quem) e o arquivo opcional de uma resposta rápida. Só colunas novas.
module.exports = {
  up: async (q: QueryInterface) => {
    const messages = (await q.describeTable("Messages")) as any;
    if (!messages.failCode) await q.addColumn("Messages", "failCode", { type: DataTypes.INTEGER, allowNull: true });
    const contacts = (await q.describeTable("Contacts")) as any;
    if (!contacts.blockedAt) await q.addColumn("Contacts", "blockedAt", { type: DataTypes.DATE, allowNull: true });
    if (!contacts.blockedBy) await q.addColumn("Contacts", "blockedBy", { type: DataTypes.INTEGER, allowNull: true });
    const answers = (await q.describeTable("QuickAnswers")) as any;
    if (!answers.mediaPath) await q.addColumn("QuickAnswers", "mediaPath", { type: DataTypes.STRING, allowNull: true });
    if (!answers.mediaType) await q.addColumn("QuickAnswers", "mediaType", { type: DataTypes.STRING, allowNull: true });
    if (!answers.mediaName) await q.addColumn("QuickAnswers", "mediaName", { type: DataTypes.STRING, allowNull: true });
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("Messages", "failCode");
    await q.removeColumn("Contacts", "blockedAt");
    await q.removeColumn("Contacts", "blockedBy");
    await q.removeColumn("QuickAnswers", "mediaPath");
    await q.removeColumn("QuickAnswers", "mediaType");
    await q.removeColumn("QuickAnswers", "mediaName");
  }
};
