import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// ESP-024 parte E: a window in which the agent may collect the slips of a polo in the SIAA; the approver is asked to approve the second factor
@Table({ tableName: "BilletCollectWindows" })
export default class BilletCollectWindow extends Model<BilletCollectWindow> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column poloId: number;
  @Column startsAt: Date;
  @Column endsAt: Date;
  @Default("agendada") @Column status: string;
  @Column statusNote: string;
  @Column createdBy: number;
  @Default("") @Column createdByName: string;
  @Default(0) @Column alertCount: number;
  @Column lastAlertAt: Date;
  @Column pendingKind: string;
  @Default(false) @Column resend: boolean;
  @Column lastSignalAt: Date;
  @Column approvedAt: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
