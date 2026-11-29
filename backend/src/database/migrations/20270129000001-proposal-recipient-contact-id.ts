import { QueryInterface, DataTypes } from "sequelize";

// A proposal "avulsa" may be for a contact already saved (chosen in the form): when it is generated, the lead is made on that contact,
// so the conversation, the proposal and the lead are the same person.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Proposals");
    if (!table.recipientContactId) {
      await queryInterface.addColumn("Proposals", "recipientContactId", {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "Contacts", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL"
      });
    }
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Proposals", "recipientContactId");
  }
};
