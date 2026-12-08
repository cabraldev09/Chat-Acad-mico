import { QueryInterface, DataTypes } from "sequelize";

// Publicações: uma publicação para várias redes (Instagram, Página do Facebook e TikTok juntos). Cada rede continua sendo uma linha
// própria em SocialPosts (a fila, a reserva, as tentativas e a situação são de cada uma, e uma rede que falha não segura a outra);
// `groupId` liga as linhas que nasceram da mesma publicação, para a tela editar, apagar e mostrar tudo junto (docs/PUBLICACOES.md).
// Só coluna nova: os posts antigos ficam sem grupo e a tela trata cada um como uma publicação de uma rede só.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("SocialPosts", "groupId", { type: DataTypes.STRING(36), allowNull: true });
    await queryInterface.addIndex("SocialPosts", ["groupId"]);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeIndex("SocialPosts", ["groupId"]);
    await queryInterface.removeColumn("SocialPosts", "groupId");
  }
};
