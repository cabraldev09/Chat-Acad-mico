import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// An account of a network that is only for publishing (TikTok), see migrations/20270307000001-social-accounts.ts. The tokens in
// `config` are sealed (helpers/Secrets.ts sealConfig / openConfig).
@Table({ tableName: "SocialAccounts" })
export default class SocialAccount extends Model<SocialAccount> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column network: string;
  @Column externalId: string;
  @Column name: string;
  @Column avatarUrl: string;
  @Default("{}") @Column(DataType.TEXT) config: string;
  @Default("CONNECTED") @Column status: string;
  @Column ownerId: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
