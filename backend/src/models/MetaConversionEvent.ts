import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// An event for the Meta Conversions API (MarketingServices/MetaConversions): queued, retried with backoff, given up after a few attempts.
@Table({ tableName: "MetaConversionEvents" })
export default class MetaConversionEvent extends Model<MetaConversionEvent> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column eventId: string;
  @Column eventName: string;
  @Column leadId: number;
  // the event as it goes to the Meta: phone and e-mail only as SHA-256
  @Column(DataType.TEXT) payload: string;
  @Column(DataType.DECIMAL(10, 2)) value: number;
  @Default(false) @Column test: boolean;
  // pending | sending | sent | failed | expired
  @Default("pending") @Column status: string;
  @Default(0) @Column attempts: number;
  @Column nextAttemptAt: Date;
  @Column claimedAt: Date;
  @Column sentAt: Date;
  @Column lastError: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
