import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, AllowNull, Default } from "sequelize-typescript";

// a move of the funnel an AI suggests and a person confirms (see the migration 20270328000001-stage-suggestions)
@Table
class StageSuggestion extends Model<StageSuggestion> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  leadId: number;

  @Default("move")
  @Column
  kind: string;

  @Column
  fromStageId: number;

  @Column
  toStageId: number;

  @Column
  toKey: string;

  @Column
  lostReason: string;

  @AllowNull(false)
  @Column
  source: string;

  @Column
  reason: string;

  @Column
  evidence: string;

  @Column
  certainty: string;

  @Default("pending")
  @Column
  status: string;

  @Column
  decidedBy: number;

  @Column(DataType.DATE)
  decidedAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default StageSuggestion;
