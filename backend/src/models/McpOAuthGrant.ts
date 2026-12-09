import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType, BelongsTo, ForeignKey } from "sequelize-typescript";

import McpOAuthClient from "./McpOAuthClient";
import User from "./User";

// Uma conexão de assistente: a pessoa permitiu que este cliente use o sistema em nome dela (Meu perfil > Assistentes conectados). Vale até
// ser desconectada (revokedAt); a pessoa usa sempre o perfil e os polos que tem agora, lidos a cada pedido.
@Table({ tableName: "McpOAuthGrants" })
class McpOAuthGrant extends Model<McpOAuthGrant> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => McpOAuthClient)
  @Column
  clientId: number;

  @BelongsTo(() => McpOAuthClient, "clientId")
  client: McpOAuthClient;

  @ForeignKey(() => User)
  @Column
  userId: number;

  @BelongsTo(() => User, "userId")
  user: User;

  // "mcp:read mcp:write"
  @Column(DataType.STRING(100))
  scopes: string;

  @Column(DataType.TEXT)
  resource: string;

  @Column
  lastUsedAt: Date;

  @Column
  revokedAt: Date;

  @Column
  revokedBy: number;

  // "pessoa", "gestao", "reuso" (refresh token usado duas vezes), "senha"
  @Column(DataType.STRING(40))
  revokedReason: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default McpOAuthGrant;
