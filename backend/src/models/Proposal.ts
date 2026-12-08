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
import { cpfLookup } from "../helpers/Cpf";
import { openSecret, sealSecret } from "../helpers/Secrets";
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

  // Onda 4: every opening of the public page counts (the hot-lead notice); the first one is viewedAt
  @Default(0)
  @Column
  viewCount: number;

  @Column
  lastViewedAt: Date;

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
  // SEALED at rest like the CPF of the leads (see Lead.cpf); recipientCpfHash finds it again
  @Column({
    type: DataType.TEXT,
    get(this: any) {
      const v = this.getDataValue("recipientCpf");
      return v ? openSecret(v) : v;
    },
    set(this: any, value: string) {
      const digits = value ? String(value) : value;
      this.setDataValue("recipientCpf", digits ? (digits.startsWith("enc:v1:") ? digits : sealSecret(digits)) : digits || null);
      this.setDataValue("recipientCpfHash", digits && !digits.startsWith("enc:v1:") ? cpfLookup(digits) : digits ? this.getDataValue("recipientCpfHash") : null);
    }
  })
  recipientCpf: string;

  @Column
  recipientCpfHash: string;

  // the JSON carries the CPF as before (opened), never its sealed form nor its hash
  toJSON(): any {
    const data: any = super.toJSON();
    if (data.recipientCpf !== undefined) data.recipientCpf = this.recipientCpf;
    delete data.recipientCpfHash;
    return data;
  }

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
