import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType } from "sequelize-typescript";

// Os tokens de uma conexão: "access" (1 hora) e "refresh" (30 dias, trocado a cada uso; usado duas vezes, a conexão inteira cai). Só o hash.
@Table({ tableName: "McpOAuthTokens" })
class McpOAuthToken extends Model<McpOAuthToken> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column
  grantId: number;

  @Column(DataType.STRING(10))
  kind: string;

  @Column(DataType.STRING(64))
  tokenHash: string;

  @Column
  expiresAt: Date;

  @Column
  usedAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default McpOAuthToken;
