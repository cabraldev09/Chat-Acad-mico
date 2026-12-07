import { QueryInterface, DataTypes } from "sequelize";

// Automações (paridade A1, chave ui_v2_automacoes): cada bloco conta sucessos, alertas e erros, e guarda o último erro só como CÓDIGO de uma
// lista fechada (helpers/FlowErrors.ts) e o status HTTP, nunca texto livre (Segurança, 07/12). ADITIVA: colunas com padrão 0 / vazio.
const COLUMNS: Array<[string, any]> = [
  ["succeeded", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }],
  ["warned", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }],
  ["failed", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }],
  ["lastErrorCode", { type: DataTypes.STRING(40), allowNull: true }],
  ["lastErrorStatus", { type: DataTypes.INTEGER, allowNull: true }],
  ["lastErrorAt", { type: DataTypes.DATE, allowNull: true }]
];

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    for (const [name, def] of COLUMNS) {
      // eslint-disable-next-line no-await-in-loop
      await queryInterface.addColumn("ChatFlowStats", name, def);
    }
  },
  down: async (queryInterface: QueryInterface) => {
    for (const [name] of [...COLUMNS].reverse()) {
      // eslint-disable-next-line no-await-in-loop
      await queryInterface.removeColumn("ChatFlowStats", name);
    }
  }
};
