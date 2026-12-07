import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// ESP-024 B.9 (4b): "Pedir nova 2ª via" of a slip past its due date or replaced. One open request per slip (pedido); it becomes "coletado"
// when the new PDF arrives. Nothing is sent to the student.
@Table({ tableName: "BilletRefreshRequests" })
export default class BilletRefreshRequest extends Model<BilletRefreshRequest> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column billetId: number;
  @Column requestedBy: number;
  @Column reason: string;
  // pedido | coletado | conferido | cancelado
  @Default("pedido") @Column status: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
