import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// ESP-024 C.3: one line for each change of a field of state of a slip (payStatus, canceledAt, holdAt...): from, to, who or which origin, why, when.
// ("from" and "to" are words of SQL: the columns are fromValue and toValue.)
@Table({ tableName: "BilletEvents" })
export default class BilletEvent extends Model<BilletEvent> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column billetId: number;
  @Column field: string;
  @Column fromValue: string;
  @Column toValue: string;
  @Column actorId: number;
  // manual | planilha | tela | sistema
  @Default("manual") @Column origin: string;
  @Column reason: string;
  @Column at: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
