import { QueryInterface, DataTypes } from "sequelize";

// The weekly training in the bell (workers/WeeklyCoaching.ts) carries the 3 points to improve with how to do each one: the text of a notice
// grows from 400 to 1000 characters. Only widens the column (nothing is lost), so the old version keeps working with it.
// migracao-destrutiva-aprovada: changeColumn que só aumenta o tamanho de um texto (não apaga nem renomeia nada).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.changeColumn("Notifications", "body", { type: DataTypes.STRING(1000), allowNull: true });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`UPDATE "Notifications" SET body = LEFT(body, 400) WHERE LENGTH(body) > 400`);
    await queryInterface.changeColumn("Notifications", "body", { type: DataTypes.STRING(400), allowNull: true });
  }
};
