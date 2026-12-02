import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AllowNull, ForeignKey } from "sequelize-typescript";
import User from "./User";

// One refresh token of a login (its jti), in a chain (family) that starts at the login
@Table
class RefreshSession extends Model<RefreshSession> {
  @PrimaryKey
  @Column(DataType.STRING(36))
  id: string;

  @ForeignKey(() => User)
  @AllowNull(false)
  @Column
  userId: number;

  @AllowNull(false)
  @Column(DataType.STRING(36))
  family: string;

  @Column(DataType.DATE)
  usedAt: Date;

  @Column(DataType.DATE)
  revokedAt: Date;

  @AllowNull(false)
  @Column(DataType.DATE)
  expiresAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default RefreshSession;
