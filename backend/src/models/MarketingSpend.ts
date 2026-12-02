import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, AllowNull } from "sequelize-typescript";

// money spent to attract students, by month and channel (see the migrations 20261118000003 and 20270203000001)
@Table
class MarketingSpend extends Model<MarketingSpend> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  // YYYY-MM
  @AllowNull(false)
  @Column
  month: string;

  // the channel (MarketingController.MARKETING_CHANNELS)
  @AllowNull(false)
  @Column
  source: string;

  @Column
  campaign: string;

  @AllowNull(false)
  @Column(DataType.DECIMAL(12, 2))
  amount: number;

  @Column(DataType.TEXT)
  note: string;

  // the polo the money was spent for; empty = every polo (split by the share of new leads of the channel in the month)
  @Column
  poloId: number;

  @Column
  institutionId: number;

  @Column
  createdBy: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default MarketingSpend;
