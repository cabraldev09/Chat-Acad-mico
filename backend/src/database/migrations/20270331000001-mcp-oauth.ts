import { QueryInterface, DataTypes } from "sequelize";

// Conectar um assistente de IA com a própria conta (docs/API-V1.md, "Servidor MCP"): o servidor de autorização OAuth 2.1 do MCP.
// Só tabelas novas: os clientes registrados (o programa do assistente, sem segredo), as conexões de cada pessoa (o que aparece em
// "Assistentes conectados"), os códigos de uma vez e os tokens. Códigos e tokens ficam só como hash (SHA-256).
module.exports = {
  up: async (q: QueryInterface) => {
    const user = { type: DataTypes.INTEGER, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" };
    await q.createTable("McpOAuthClients", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      clientId: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      name: { type: DataTypes.STRING(100), allowNull: false },
      redirectUris: { type: DataTypes.JSONB, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    const client = { type: DataTypes.INTEGER, allowNull: false, references: { model: "McpOAuthClients", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" };
    await q.createTable("McpOAuthGrants", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      clientId: client,
      userId: { ...user, allowNull: false },
      scopes: { type: DataTypes.STRING(100), allowNull: false },
      resource: { type: DataTypes.TEXT, allowNull: false },
      lastUsedAt: { type: DataTypes.DATE, allowNull: true },
      revokedAt: { type: DataTypes.DATE, allowNull: true },
      revokedBy: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      revokedReason: { type: DataTypes.STRING(40), allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("McpOAuthGrants", ["userId"], { name: "mcp_oauth_grants_user" });
    await q.createTable("McpOAuthCodes", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      codeHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      clientId: client,
      userId: { ...user, allowNull: false },
      redirectUri: { type: DataTypes.TEXT, allowNull: false },
      codeChallenge: { type: DataTypes.STRING(128), allowNull: false },
      scopes: { type: DataTypes.STRING(100), allowNull: false },
      resource: { type: DataTypes.TEXT, allowNull: false },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
      // the connection made with this code: a code used twice takes it down (RFC 6749 4.1.2)
      grantId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "McpOAuthGrants", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.createTable("McpOAuthTokens", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      grantId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "McpOAuthGrants", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      kind: { type: DataTypes.STRING(10), allowNull: false },
      tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("McpOAuthTokens", ["grantId"], { name: "mcp_oauth_tokens_grant" });
    await q.addIndex("McpOAuthTokens", ["expiresAt"], { name: "mcp_oauth_tokens_expires" });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("McpOAuthTokens");
    await q.dropTable("McpOAuthCodes");
    await q.dropTable("McpOAuthGrants");
    await q.dropTable("McpOAuthClients");
  }
};
