import Model from "./BaseModel";
import {
  Table,
  Column,
  DataType,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
  AutoIncrement,
  Default,
  AllowNull,
  ForeignKey,
  BelongsTo,
  BelongsToMany,
  HasMany
} from "sequelize-typescript";
import Pipeline from "./Pipeline";

@Table
class LeadStage extends Model<LeadStage> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  name: string;

  @AllowNull(false)
  @Column
  color: string;

  // open | won | lost
  @Default("open")
  @Column
  type: string;

  @Default(0)
  @Column
  position: number;

  // the funnel this column belongs to (null = the default funnel)
  @ForeignKey(() => Pipeline)
  @Column(DataType.INTEGER)
  pipelineId: number | null;

  // what to do in this column (shown on the board, on the lead and to the commercial AI)
  @Column(DataType.TEXT)
  guide: string | null;

  // days a lead of this column may go without contact before it shows as cooling down (null = 3, 0 = never)
  @Column(DataType.INTEGER)
  staleDays: number | null;

  // the types of task that must be concluded before a lead enters this column by hand ("any" = any task); empty = none
  @Default([])
  @Column(DataType.JSONB)
  requiredTaskTypes: string[];

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default LeadStage;
