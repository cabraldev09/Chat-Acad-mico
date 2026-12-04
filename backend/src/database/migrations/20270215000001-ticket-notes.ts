import { QueryInterface, DataTypes } from "sequelize";

// Internal notes inside a conversation: written by the team, never sent to the client. A note can call teammates (@) and be pinned on
// top of the conversation. It follows the lead of the conversation (leadId) so the lead's history shows it too.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("TicketNotes", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      ticketId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Tickets", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      leadId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Leads", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      userId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      body: { type: DataTypes.TEXT, allowNull: false },
      mentions: { type: DataTypes.TEXT, allowNull: true },
      pinnedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("TicketNotes", ["ticketId", "createdAt"], { name: "ticket_notes_ticket" });
    await q.addIndex("TicketNotes", ["leadId"], { name: "ticket_notes_lead" });
  },
  // desfaz só a tabela criada acima
  down: async (q: QueryInterface) => {
    await q.dropTable("TicketNotes");
  }
};
