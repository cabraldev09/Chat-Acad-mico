import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, AllowNull, Default } from "sequelize-typescript";

// one run of the automatic follow-up on a lead (see the migration 20270327000001-lead-pilots)
@Table
class LeadPilot extends Model<LeadPilot> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  leadId: number;

  @Column
  ticketId: number;

  @Default(0)
  @Column
  step: number;

  @Default("active")
  @Column
  status: string;

  @Column
  stopReason: string;

  @Column(DataType.DATE)
  nextDueAt: Date;

  @Column(DataType.DATE)
  lastSentAt: Date;

  @AllowNull(false)
  @Column(DataType.DATE)
  startedAt: Date;

  @Column(DataType.DATE)
  endedAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default LeadPilot;
