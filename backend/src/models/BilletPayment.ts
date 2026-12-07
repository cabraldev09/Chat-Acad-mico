import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// ESP-024 C.3: the payment of a slip, ONE row per slip (a second payment of the same slip is ignored). An undone payment keeps its row, marked.
@Table({ tableName: "BilletPayments" })
export default class BilletPayment extends Model<BilletPayment> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column billetId: number;
  @Column(DataType.DATEONLY) paidAt: string;
  @Column amountCents: number;
  // manual | planilha | tela
  @Column source: string;
  @Column importedBy: number;
  @Column importedAt: Date;
  @Column undoneAt: Date;
  @Column undoneBy: number;
  @Column undoneReason: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
