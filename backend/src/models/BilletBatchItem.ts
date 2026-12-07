import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

@Table({ tableName: "BilletBatchItems" })
export default class BilletBatchItem extends Model<BilletBatchItem> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column batchId: number;
  @Column billetId: number;
  // ESP-024 S-2: the SHA-256 of the PDF the approver saw (set at the approval; empty = not approved or unknown: the slip is not valid)
  @Column approvedSha256: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
