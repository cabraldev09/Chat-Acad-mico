import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// ESP-024 parte E.6: one line per alert and channel. The recipient is an id or a label, never the e-mail. Kept 12 months.
@Table({ tableName: "BilletAlertLogs" })
export default class BilletAlertLog extends Model<BilletAlertLog> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column windowId: number;
  @Column kind: string;
  @Column channel: string;
  @Column recipient: string;
  @Column sentAt: Date;
  @Column result: string;
  @Column outcome: string;
  @Column createdBy: number;
  @Column createdByName: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
