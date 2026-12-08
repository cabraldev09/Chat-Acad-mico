import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType } from "sequelize-typescript";

// O código de autorização de uma vez (10 minutos), preso ao cliente, ao endereço de volta, ao desafio PKCE e à pessoa. Só o hash.
@Table({ tableName: "McpOAuthCodes" })
class McpOAuthCode extends Model<McpOAuthCode> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.STRING(64))
  codeHash: string;

  @Column
  clientId: number;

  @Column
  userId: number;

  @Column(DataType.TEXT)
  redirectUri: string;

  @Column(DataType.STRING(128))
  codeChallenge: string;

  @Column(DataType.STRING(100))
  scopes: string;

  @Column(DataType.TEXT)
  resource: string;

  @Column
  expiresAt: Date;

  @Column
  usedAt: Date;

  @Column
  grantId: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default McpOAuthCode;
