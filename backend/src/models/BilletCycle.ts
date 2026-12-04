import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// The slips of one polo in one month (ESP-021): the list of the month, the PDFs imported and the batches come from it.
@Table({ tableName: "BilletCycles" })
export default class BilletCycle extends Model<BilletCycle> {
  @PrimaryKey @AutoIncrement @Column id: number;
  // AAAA-MM
  @Column month: string;
  @Column poloId: number;
  // aberto | fechado
  @Default("aberto") @Column status: string;
  @Column createdBy: number;
  @Column statusImportedAt: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
