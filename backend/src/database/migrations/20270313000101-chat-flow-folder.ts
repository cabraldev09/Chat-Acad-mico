import { QueryInterface, DataTypes } from "sequelize";

// Automações (paridade A5, chave ui_v2_automacoes): o grupo de cada fluxo na lista (ex.: "Captação", "Pós-venda"). ADITIVA: uma coluna
// opcional; os fluxos de hoje ficam sem grupo ("Sem grupo" na lista) e nada mais muda. A volta tira só a coluna.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("ChatFlows", "folder", { type: DataTypes.STRING(40), allowNull: true });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("ChatFlows", "folder");
  }
};
