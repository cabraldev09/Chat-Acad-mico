import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// ESP-024 S-3: who opened (or was refused) the PDF of a slip, by which route. Ids only (no name, RGM, CPF or amount). Only the administrator
// reads it; no route edits or erases a line; kept for 12 months.
@Table({ tableName: "BilletAccessLog" })
export default class BilletAccessLog extends Model<BilletAccessLog> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column billetId: number;
  @Column userId: number;
  @Column role: string;
  @Column route: string;
  // viewed | sent | refresh_requested | denied
  @Column action: string;
  @Column channel: string;
  @Column at: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
