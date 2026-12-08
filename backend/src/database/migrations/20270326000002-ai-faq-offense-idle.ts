import { QueryInterface, DataTypes } from "sequelize";

// Práticas de atendimento do agente de IA: a ação de cada pergunta frequente (responder, passar para a equipe ou encerrar) e o setor que
// recebe; a contagem de ofensas da conversa (só o número, nunca o texto) e quando o agente perguntou "Posso ajudar em mais alguma coisa?"
// para quem sumiu. Só colunas novas, todas opcionais.
module.exports = {
  up: async (q: QueryInterface) => {
    const docs = (await q.describeTable("KbDocuments")) as any;
    if (!docs.faqAction) await q.addColumn("KbDocuments", "faqAction", { type: DataTypes.STRING, allowNull: true });
    if (!docs.faqSector) await q.addColumn("KbDocuments", "faqSector", { type: DataTypes.STRING, allowNull: true });
    const tickets = (await q.describeTable("Tickets")) as any;
    if (!tickets.aiOffenses) await q.addColumn("Tickets", "aiOffenses", { type: DataTypes.INTEGER, allowNull: true });
    if (!tickets.aiIdleAskedAt) await q.addColumn("Tickets", "aiIdleAskedAt", { type: DataTypes.DATE, allowNull: true });
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("KbDocuments", "faqAction");
    await q.removeColumn("KbDocuments", "faqSector");
    await q.removeColumn("Tickets", "aiOffenses");
    await q.removeColumn("Tickets", "aiIdleAskedAt");
  }
};
