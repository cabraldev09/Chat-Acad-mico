import { QueryInterface, DataTypes } from "sequelize";

// K10: a pesquisa de satisfação ao finalizar a conversa, ligada por número (a tutoria pode ligar só no número dela). Desligada em todos
// os números que já existem: nada muda até a gestão ligar. Só coluna nova.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const cols = await queryInterface.describeTable("Whatsapps");
    if (!(cols as any).npsOnClose) await queryInterface.addColumn("Whatsapps", "npsOnClose", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Whatsapps", "npsOnClose");
  }
};
