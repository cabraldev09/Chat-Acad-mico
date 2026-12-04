import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// The history of a batch: created, sent for approval, approved, refused (with the reason), back to draft (and why), cancelled.
@Table({ tableName: "BilletBatchEvents" })
export default class BilletBatchEvent extends Model<BilletBatchEvent> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column batchId: number;
  @Column userId: number;
  @Column action: string;
  @Column note: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
