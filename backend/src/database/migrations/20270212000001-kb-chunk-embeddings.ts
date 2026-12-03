import { QueryInterface, DataTypes } from "sequelize";

// Search by meaning in the knowledge base: each passage keeps its OpenAI embedding (text-embedding-3-small, 512 numbers stored as
// float32 in base64). Empty while the passage was not read yet (no OpenAI key, cap reached): the search then uses only the words.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const chunk: any = await queryInterface.describeTable("KbChunks");
    if (!chunk.embedding) await queryInterface.addColumn("KbChunks", "embedding", { type: DataTypes.TEXT, allowNull: true });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("KbChunks", "embedding");
  }
};
