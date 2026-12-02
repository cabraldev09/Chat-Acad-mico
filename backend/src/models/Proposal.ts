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
  BelongsTo
} from "sequelize-typescript";

import Lead from "./Lead";
import Course from "./Course";
import ProposalTemplate from "./ProposalTemplate";
import Institution from "./Institution";
import User from "./User";

@Table
class Proposal extends Model<Proposal> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  token: string;

  // draft | sent | accepted | declined
  @Default("draft")
  @Column
  status: string;

  @Column
  courseName: string;

  @Column(DataType.DECIMAL(10, 2))
  grossFee: number;

  @Column(DataType.DECIMAL(10, 2))
  firstMonthly: number;

  @Column(DataType.DECIMAL(5, 2))
  bolsaPct: number;

  @AllowNull(false)
  @Column(DataType.TEXT({ length: "long" }))
  params: string;

  @Column
  sentAt: Date;

  @Column
  viewedAt: Date;

  // the last day the conditions of the proposal hold (old proposals of the former recovery campaign have it)
  @Column(DataType.DATEONLY)
  validUntil: string;

  @ForeignKey(() => Lead)
  @Column
  leadId: number;

  // a proposal without a lead ("avulsa") keeps the name of the person it is for
  @Column
  recipientName: string;

  // optional, only for an "avulsa": the CPF (digits) and the phone (digits) of the person, to find it again and to know who to contact
  @Column
  recipientCpf: string;

  @Column
  recipientPhone: string;

  // who takes the lead in the CRM when the "avulsa" is generated (empty = who made it)
  @Column
  recipientOwnerId: number;

  // the contact the "avulsa" was made for, when one was chosen (the lead is made on it)
  @Column
  recipientContactId: number;

  @BelongsTo(() => Lead)
  lead: Lead;

  @ForeignKey(() => Course)
  @Column
  courseId: number;

  @BelongsTo(() => Course)
  course: Course;

  @ForeignKey(() => ProposalTemplate)
  @Column
  templateId: number;

  @BelongsTo(() => ProposalTemplate)
  template: ProposalTemplate;

  @ForeignKey(() => Institution)
  @Column
  institutionId: number;

  @BelongsTo(() => Institution)
  institution: Institution;

  @ForeignKey(() => User)
  @Column
  createdBy: number;

  // the affiliate behind the lead when the proposal was made
  @Column
  affiliateId: number;

  @BelongsTo(() => User, "createdBy")
  author: User;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default Proposal;
