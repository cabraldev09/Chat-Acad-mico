import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType, Default, ForeignKey } from "sequelize-typescript";
import LeadStage from "./LeadStage";

// a trigger of a column of the funnel; see services/CrmServices/StageAutomations
@Table
class StageAutomation extends Model<StageAutomation> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => LeadStage)
  @Column(DataType.INTEGER)
  stageId: number;

  @Default("enter")
  @Column(DataType.STRING(16))
  when: string;

  @Default(0)
  @Column(DataType.INTEGER)
  delayMinutes: number;

  @Default({})
  @Column(DataType.JSONB)
  conditions: Record<string, any>;

  @Column(DataType.STRING(24))
  action: string;

  @Default({})
  @Column(DataType.JSONB)
  params: Record<string, any>;

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  @Default(0)
  @Column(DataType.INTEGER)
  position: number;

  @Default(0)
  @Column(DataType.INTEGER)
  runCount: number;

  @Column(DataType.DATE)
  lastRunAt: Date | null;

  @Column(DataType.INTEGER)
  createdBy: number | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default StageAutomation;
