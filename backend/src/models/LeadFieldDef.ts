import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType, Default } from "sequelize-typescript";

// a field the management added to the lead (see services/CrmServices/CustomFields)
@Table
class LeadFieldDef extends Model<LeadFieldDef> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  // stable key (the API and the imports use it); the name may change, the code does not
  @Column(DataType.STRING(40))
  code: string;

  @Column(DataType.STRING(80))
  name: string;

  @Default("text")
  @Column(DataType.STRING(16))
  type: string;

  @Default([])
  @Column(DataType.JSONB)
  options: string[];

  @Column(DataType.STRING(60))
  group: string | null;

  @Default(0)
  @Column(DataType.INTEGER)
  position: number;

  // the stages a lead only enters with this field filled
  @Default([])
  @Column(DataType.JSONB)
  requiredStageIds: number[];

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default LeadFieldDef;
