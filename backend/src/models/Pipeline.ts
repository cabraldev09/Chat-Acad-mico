import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType, Default } from "sequelize-typescript";

// a funnel of the CRM, with its own columns (LeadStage.pipelineId); see services/CrmServices/Pipelines
@Table
class Pipeline extends Model<Pipeline> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.STRING(60))
  name: string;

  @Default(0)
  @Column(DataType.INTEGER)
  position: number;

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  // the funnel of every lead that no other funnel takes (and of everything that existed before the funnels)
  @Default(false)
  @Column(DataType.BOOLEAN)
  isDefault: boolean;

  @Default([])
  @Column(DataType.JSONB)
  courseLevels: string[];

  // what the cards of this funnel show (CrmServices/Stale.cleanCard); null = the card of before
  @Column(DataType.JSONB)
  card: any;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default Pipeline;
