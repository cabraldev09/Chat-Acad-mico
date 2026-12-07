import { QueryInterface, DataTypes } from "sequelize";

// ESP-024 6a: "secretaria" without a new role: a permission of the user (Users.billetDesk, only the administrator turns it on, with a record) and
// the official number of each polo the desk answers by (Polos.billetDeskWhatsappId, S-1). ADDITIVE: everything starts off.
const user = { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" };

module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("Users", "billetDesk", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
    await q.addColumn("Users", "billetDeskBy", user);
    await q.addColumn("Users", "billetDeskAt", { type: DataTypes.DATE, allowNull: true });
    await q.addColumn("Polos", "billetDeskWhatsappId", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Whatsapps", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" });
    await q.addColumn("Polos", "billetDeskBy", user);
    await q.addColumn("Polos", "billetDeskAt", { type: DataTypes.DATE, allowNull: true });
    // who turned the permission on or off for whom, and when (and the number chosen for a polo)
    await q.createTable("BilletDeskLog", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      // user | polo
      kind: { type: DataTypes.STRING(8), allowNull: false },
      userId: user,
      poloId: { type: DataTypes.INTEGER, allowNull: true },
      actorId: user,
      value: { type: DataTypes.STRING(40), allowNull: true },
      at: { type: DataTypes.DATE, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("BilletDeskLog");
    await q.removeColumn("Polos", "billetDeskAt");
    await q.removeColumn("Polos", "billetDeskBy");
    await q.removeColumn("Polos", "billetDeskWhatsappId");
    await q.removeColumn("Users", "billetDeskAt");
    await q.removeColumn("Users", "billetDeskBy");
    await q.removeColumn("Users", "billetDesk");
  }
};
