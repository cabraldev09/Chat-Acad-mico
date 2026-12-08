import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType } from "sequelize-typescript";

// O programa de um assistente de IA (Claude, ChatGPT, Cursor...) registrado sozinho pelo registro dinâmico do OAuth (RFC 7591). Cliente
// público: não tem segredo; só o nome que ele mesmo deu e os endereços de volta exatos (services/McpServices/OAuth.ts).
@Table({ tableName: "McpOAuthClients" })
class McpOAuthClient extends Model<McpOAuthClient> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.STRING(64))
  clientId: string;

  @Column(DataType.STRING(100))
  name: string;

  @Column(DataType.JSONB)
  redirectUris: string[];

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default McpOAuthClient;
