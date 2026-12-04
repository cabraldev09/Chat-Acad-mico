import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, AllowNull, Default, HasMany } from "sequelize-typescript";

import AcademicAnalysis from "./AcademicAnalysis";
import StudentToken from "./StudentToken";

// A student with access to the portal (not a user of the system): identified by the RGM, signs in with a password the
// student chooses through the invitation link.
@Table({ tableName: "Students" })
class Student extends Model<Student> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  rgm: string;

  @AllowNull(false)
  @Column
  name: string;

  @Column
  email: string;

  @Column
  phone: string;

  // the academic e-mail the institution created for the student (what they log in with on the institution's systems); informed by the tutor
  @Column
  academicEmail: string;

  // when the tutor sent the access (RGM, academic e-mail and the link of the portal) to the student
  @Column(DataType.DATE)
  accessSentAt: Date;

  @Column
  courseName: string;

  @Column
  poloId: number;

  // the tutor (or coordinator) who follows this student: sees and uploads for them
  @Column
  responsibleUserId: number;

  @Column
  leadId: number;

  @Column
  passwordHash: string;

  @Column(DataType.DATE)
  activatedAt: Date;

  @Column(DataType.DATE)
  blockedAt: Date;

  // blocking, changing the e-mail or resetting the password raises it: every older session stops working
  @Default(0)
  @Column
  sessionVersion: number;

  @Column(DataType.DATE)
  lastLoginAt: Date;

  // ESP-021, D1: the status of the student in the relation of the SIAA (WACDREL19) as it came ("0 - Em Curso" → code "0", text "Em Curso"),
  // the semester of the relation, when and for which cycle (AAAA-MM) it was imported, and the administrator's adjustment of "counts as active
  // for the slips" (null = follows the status), always with who, when and why
  @Column siaaStatusCode: string;
  @Column siaaStatusText: string;
  @Column siaaTerm: string;
  @Column(DataType.DATE) siaaStatusAt: Date;
  @Column siaaStatusMonth: string;
  @Column(DataType.BOOLEAN) financeActiveOverride: boolean | null;
  @Column financeOverrideBy: number;
  @Column(DataType.DATE) financeOverrideAt: Date;
  @Column financeOverrideNote: string;

  // ESP-021, O-01: the consent to receive the slips by WhatsApp (matricula | matricula_confirmada_dono_2026-12-04 | admin); withdrawing it
  // writes only whatsappOptInRevokedAt
  @Column(DataType.DATE) whatsappOptInAt: Date;
  @Column whatsappOptInSource: string;
  @Column whatsappOptInBy: number;
  @Column whatsappOptInTermVersion: string;
  @Column whatsappOptInDocRef: string;
  @Column whatsappOptInNote: string;
  @Column(DataType.DATE) whatsappOptInRevokedAt: Date;

  @HasMany(() => AcademicAnalysis)
  analyses: AcademicAnalysis[];

  @HasMany(() => StudentToken)
  tokens: StudentToken[];

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default Student;
