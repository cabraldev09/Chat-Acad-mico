import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// ESP-024 PR 10 (S-10): one line per export of the RGMs without a PDF: who, when, which polo and month, how many. Never the RGMs.
@Table({ tableName: "BilletExportLogs" })
export default class BilletExportLog extends Model<BilletExportLog> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column userId: number;
  @Column poloId: number;
  @Column month: string;
  @Column kind: string;
  @Column rows: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
