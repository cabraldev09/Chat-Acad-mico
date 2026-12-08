import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, AllowNull, Default } from "sequelize-typescript";

// the enrollment form a lead fills in by a personal link (see the migration); data and files are sealed (services/CrmServices/EnrollmentForm)
@Table
class EnrollmentForm extends Model<EnrollmentForm> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  leadId: number;

  @AllowNull(false)
  @Column
  token: string;

  @Column(DataType.TEXT)
  data: string;

  @Column(DataType.TEXT)
  files: string;

  @Default(0)
  @Column
  progress: number;

  @Column(DataType.DATE)
  consentAt: Date;

  // ESP-021: the financial consent (slips and financial notices by WhatsApp and e-mail), separate from consentAt (the use of the data):
  // when, the version of the term and the hash of the text shown (the text itself stays in ConsentTerms)
  @Column(DataType.DATE)
  financeCommsConsentAt: Date;

  @Column
  financeCommsTermVersion: string;

  @Column
  financeCommsTermHash: string;

  @Column(DataType.DATE)
  submittedAt: Date;

  @Column(DataType.DATE)
  lastSavedAt: Date;

  // the owner was told once that the form was started and not sent (the hot-lead notice)
  @Column(DataType.DATE)
  stalledNoticeAt: Date;

  @Column(DataType.DATE)
  sentAt: Date;

  @Column(DataType.DATE)
  expiresAt: Date;

  @Column
  createdBy: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default EnrollmentForm;
