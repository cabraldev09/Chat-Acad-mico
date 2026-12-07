import { QueryInterface, DataTypes } from "sequelize";

// Instagram: a comment trigger may "exigir seguir o perfil". When the person answers the private message and does not follow the account
// yet, the system asks once and waits for the tap on "Já sigo"; this column keeps when it asked (services/ChannelServices/InstagramComments.ts).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("InstagramCommentActions", "followAskedAt", { type: DataTypes.DATE, allowNull: true });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("InstagramCommentActions", "followAskedAt");
  }
};
