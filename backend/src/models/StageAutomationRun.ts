import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType, Default, ForeignKey, BelongsTo } from "sequelize-typescript";
import StageAutomation from "./StageAutomation";

// one run of a trigger of a column for one lead: waiting for its time, done, skipped (the lead left the column...) or failed
@Table
class StageAutomationRun extends Model<StageAutomationRun> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => StageAutomation)
  @Column(DataType.INTEGER)
  automationId: number;

  @BelongsTo(() => StageAutomation)
  automation: StageAutomation;

  @Column(DataType.INTEGER)
  leadId: number;

  @Column(DataType.DATE)
  dueAt: Date;

  @Default("pending")
  @Column(DataType.STRING(12))
  status: string;

  @Column(DataType.STRING(200))
  note: string | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default StageAutomationRun;
