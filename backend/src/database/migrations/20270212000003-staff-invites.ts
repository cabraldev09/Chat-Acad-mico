import { QueryInterface, DataTypes } from "sequelize";

// The invite of a person of the team (setup assistant, Equipe): the same single-use link of "Esqueci minha senha" (PasswordResets), with a
// longer validity and the purpose "invite": the person creates the password and no "your password was changed" notice goes out.
module.exports = {
  up: async (q: QueryInterface) => {
    const table = (await q.describeTable("PasswordResets")) as any;
    if (!table.purpose) await q.addColumn("PasswordResets", "purpose", { type: DataTypes.STRING(10), allowNull: false, defaultValue: "reset" });
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("PasswordResets", "purpose");
  }
};
