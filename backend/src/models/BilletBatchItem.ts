import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

@Table({ tableName: "BilletBatchItems" })
export default class BilletBatchItem extends Model<BilletBatchItem> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column batchId: number;
  @Column billetId: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
