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
  HasMany,
  HasOne,
  BeforeCreate
} from "sequelize-typescript";

import Course from "./Course";
import LeadStage from "./LeadStage";
import User from "./User";
import Contact from "./Contact";
import Polo from "./Polo";
import Tag from "./Tag";
import LeadTag from "./LeadTag";
import LeadActivity from "./LeadActivity";
import LeadTask from "./LeadTask";
import Payment from "./Payment";
import Affiliate from "./Affiliate";
import LeadCommercial from "./LeadCommercial";
import { cpfLookup, maskCpf } from "../helpers/Cpf";
import { openSecret, sealSecret } from "../helpers/Secrets";

@Table
class Lead extends Model<Lead> {
  // the university of the lead: the one of its conversation (the number it wrote to), of the form or of the affiliate link; else the default
  @Column
  institutionId: number;

  @BeforeCreate
  static async setInstitution(lead: Lead): Promise<void> {
    if (lead.institutionId) return;
    const { institutionIdForContact } = await import("../helpers/Institution");
    lead.institutionId = (await institutionIdForContact(lead.contactId)) as number;
  }

  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  name: string;

  @Column
  phone: string;

  @Column
  email: string;

  @Column
  city: string;

  @Column
  state: string;

  @Column
  modality: string;

  @Column
  shift: string;

  @Column
  entryTerm: string;

  @Column
  educationLevel: string;

  // what the person is looking for: Graduação, Técnico, Técnico por competência, Pós-graduação
  @Column
  courseLevel: string;

  // digits only, SEALED at rest (sealSecret): the getter opens it, the setter seals it and keeps the hash that finds it again (cpfHash).
  // Never serialised (see toJSON), the detail endpoint adds it back
  @Column({
    type: DataType.TEXT,
    get(this: any) {
      const v = this.getDataValue("cpf");
      return v ? openSecret(v) : v;
    },
    set(this: any, value: string) {
      const digits = value ? String(value) : value;
      this.setDataValue("cpf", digits ? (digits.startsWith("enc:v1:") ? digits : sealSecret(digits)) : digits || null);
      this.setDataValue("cpfHash", digits && !digits.startsWith("enc:v1:") ? cpfLookup(digits) : digits ? this.getDataValue("cpfHash") : null);
    }
  })
  cpf: string;

  // the keyed hash of the CPF (helpers/Cpf.cpfLookup): the lookups of a CPF use it, never the sealed column
  @Column
  cpfHash: string;

  // Vestibular, ENEM, Transferência...
  @Column
  admissionType: string;

  // semester of the course the candidate enters (transfers start later)
  @Default(1)
  @Column
  entrySemester: number;

  // extra semesters beyond the curriculum (adaptations / dependencies)
  @Default(0)
  @Column
  extraSemesters: number;

  // how soon the candidate wants to enrol
  @Column
  decisionTimeline: string;

  // why they want the course
  @Column
  motivation: string;

  @Column
  enemScore: number;

  @Column
  financing: string;

  @Column
  source: string;

  @Column
  channel: string;

  @Column
  utmSource: string;

  @Column
  utmMedium: string;

  @Column
  utmCampaign: string;

  // the rest of the origin of a visit (capture page of the polo): utm_content, utm_term and the click ids of the Meta and Google ads
  @Column
  utmContent: string;

  @Column
  utmTerm: string;

  @Column
  fbclid: string;

  @Column
  gclid: string;

  // the ad that brought the person (Click-to-WhatsApp, Instagram or Messenger ad); the first one wins
  @Column
  adSourceId: string;

  @Column
  adHeadline: string;

  @Column
  adSourceUrl: string;

  @Column
  adSourceType: string;

  @Column
  ctwaClid: string;

  @Column
  adAt: Date;

  @Default(0)
  @Column
  score: number;

  // Onda 4: the chance of enrollment (0 to 100) from the daily model (CrmServices/WinModel), null while there is no valid model;
  // winReasons: JSON list of the short sentences that weighed most
  @Column
  winChance: number;

  @Column(DataType.TEXT)
  winReasons: string;

  @Column
  lostReason: string;

  @Column(DataType.TEXT)
  lostNote: string;

  // legacy of the former "Recuperação" screen (removed 01/12/2026): kept only so the columns stay mapped; nothing writes them any more
  @Column
  recoveryState: string;

  @Column
  recoveryAt: Date;

  @Column
  recoveryReason: string;

  @Column
  recoveryObjection: string;

  // what the reading of the conversation found: where the sale stopped, what was left pending, what could have been better in the service
  @Column
  recoveryStage: string;

  @Column(DataType.TEXT)
  recoveryPending: string;

  @Column(DataType.TEXT)
  serviceTip: string;

  // seems enrolled, by the conversation: the RGM and the day it shows (suggestions: a person confirms the enrollment)
  @Column
  rgmSuggested: string;

  @Column
  enrolledAtSuggested: Date;

  @Column
  wonAt: Date;

  @Column
  lostAt: Date;

  @Column
  firstContactAt: Date;

  // when the person first wrote (any conversation of theirs); "novo" or "importado" (came with the portfolio of a connected WhatsApp)
  @Column
  firstMessageAt: Date;

  @Default("novo")
  @Column
  origin: string;

  @Column
  lastContactAt: Date;

  @Column
  lastInboundAt: Date;

  @Column
  nextFollowUpAt: Date;

  @Column
  consentAt: Date;

  @Column(DataType.TEXT)
  notes: string;

  // the funnel the lead is in (null = the default funnel); it follows the column the lead is moved to
  @Column(DataType.INTEGER)
  pipelineId: number | null;
  // the values of the fields the management added (LeadFieldDefs), by their code
  @Default({})
  @Column(DataType.JSONB)
  customFields: Record<string, any>;

  @ForeignKey(() => Course)
  @Column
  courseId: number;

  @BelongsTo(() => Course)
  course: Course;

  @ForeignKey(() => LeadStage)
  @Column
  stageId: number;

  @BelongsTo(() => LeadStage)
  stage: LeadStage;

  @ForeignKey(() => User)
  @Column
  ownerId: number;

  @BelongsTo(() => User)
  owner: User;

  // none | pending | started | done (tutor onboarding after enrollment)
  @Default("none")
  @Column
  onboardingStatus: string;

  @Column
  onboardingTutorId: number;

  @Column
  enrolledAt: Date;

  // the registration number the institution gave the student (informed by the consultant when the enrollment is confirmed)
  @Column
  rgm: string;

  // the period the student already re-enrolled for, and when
  @Column
  reenrolledTerm: string;

  @Column
  reenrolledAt: Date;

  @Column
  onboardingStartedAt: Date;

  @Column
  onboardingDoneAt: Date;

  @Column
  onboardingAlertAt: Date;

  // JSON {step: ISO date}: the steps of the onboarding the tutor has ticked
  @Column(DataType.TEXT)
  onboardingChecklist: string;

  @Column
  indicatedBy: number;

  // the affiliate who referred this person (set only when the lead is created through the affiliate)
  @ForeignKey(() => Affiliate)
  @Column
  affiliateId: number;

  @BelongsTo(() => Affiliate)
  affiliate: Affiliate;

  @Column
  slaAlertedAt: Date;

  // comes from a conversation that existed before the number was connected: kept, but never counted
  @Default(false)
  @Column
  isHistorical: boolean;

  @ForeignKey(() => Polo)
  @Column
  poloId: number;

  @BelongsTo(() => Polo)
  polo: Polo;

  // how the polo was decided: city | wallet | flow | enrollment (see PoloServices/LeadPolo)
  @AllowNull(true)
  @Column
  poloSource: string;

  // semipresencial course: `poloId` is where the student enrolls and this is the polo of the city, where the practical classes are meant to happen
  @AllowNull(true)
  @Column
  practicePoloId: number;

  @ForeignKey(() => Contact)
  @Column
  contactId: number;

  @BelongsTo(() => Contact)
  contact: Contact;

  // what the AI agent of graduation knows about the lead (temperature, score, next action...)
  @HasOne(() => LeadCommercial, { foreignKey: "leadId" })
  commercial: LeadCommercial;

  @BelongsToMany(() => Tag, () => LeadTag)
  tags: Tag[];

  @HasMany(() => LeadActivity)
  activities: LeadActivity[];

  @HasMany(() => LeadTask)
  tasks: LeadTask[];

  @HasMany(() => Payment)
  payments: Payment[];

  toJSON(): any {
    const data: any = super.toJSON();
    const plain = this.cpf;
    data.hasCpf = !!plain;
    data.cpfMasked = maskCpf(plain);
    delete data.cpf;
    delete data.cpfHash;
    return data;
  }

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default Lead;
