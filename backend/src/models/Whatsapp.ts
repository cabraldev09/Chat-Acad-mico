import Model from "./BaseModel";
import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  DataType,
  PrimaryKey,
  AutoIncrement,
  Default,
  AllowNull,
  HasMany,
  Unique,
  BelongsToMany,
  ForeignKey,
  BelongsTo,
  BeforeUpdate,
  BeforeCreate
} from "sequelize-typescript";
import Queue from "./Queue";
import User from "./User";
import Ticket from "./Ticket";
import WhatsappQueue from "./WhatsappQueue";
import { maskConfig } from "../helpers/Secrets";

@Table
class Whatsapp extends Model<Whatsapp> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull
  @Unique
  @Column(DataType.TEXT)
  name: string;

  // the university of the group this belongs to (see models/Institution)
  @Column
  institutionId: number;

  @Column(DataType.TEXT)
  session: string;

  @Column(DataType.TEXT)
  qrcode: string;

  @Column
  status: string;

  // since when the connection is in this state (set by the hook below)
  @Column(DataType.DATE)
  statusSince: Date;

  // when it was last tried (only for the text of the warning: it does not restart statusSince)
  @Column(DataType.DATE)
  lastAttemptAt: Date;

  // a person turned it off on purpose: who and when. While set, nothing turns it on again by itself
  @Column(DataType.DATE)
  disconnectedAt: Date | null;

  @Column
  disconnectedByName: string;

  // why the connection is in this state, in words for the screen of Conexões ("o WhatsApp do celular desconectou este aparelho", ...)
  @Column(DataType.TEXT)
  statusNote: string;

  @BeforeCreate
  static async startState(instance: Whatsapp): Promise<void> {
    instance.statusSince = new Date();
    if (!instance.institutionId) {
      const { defaultInstitution } = await import("../helpers/Institution");
      instance.institutionId = (await defaultInstitution())?.id as number;
    }
  }

  @BeforeUpdate
  static trackState(instance: Whatsapp): void {
    if (instance.changed("status")) {
      instance.statusSince = new Date();
      if (instance.status === "CONNECTED") instance.disconnectedAt = null;
      // a QR Code number that drops right after the server started: a hint to check the WhatsApp Web version (once a day per number)
      if (instance.status === "DISCONNECTED") {
        const previous = instance.previous("status") as string | undefined;
        import("../services/SystemServices/QrVersionAlert").then(m => m.onQrDisconnected(instance, previous)).catch(() => undefined);
      }
    }
  }

  @Column
  battery: string;

  @Column
  plugged: boolean;

  @Column
  retries: number;

  @Column(DataType.TEXT)
  greetingMessage: string;

  @Column(DataType.TEXT)
  farewellMessage: string;

  @Default(false)
  @AllowNull
  @Column
  isDefault: boolean;

  @Default("whatsapp")
  @Column
  channel: string;

  @Column(DataType.TEXT)
  config: string;

  @Column(DataType.TEXT)
  businessHours: string;

  @Column(DataType.TEXT)
  outOfHoursMessage: string;

  // "strict" | "relaxed": how hard the sending guard limits an unofficial connection
  @Default("strict")
  @Column
  riskMode: string;

  @Column
  connectedSince: Date;

  // the number typed to connect with the pairing code (digits with country code); empty = QR Code
  @Column
  pairingPhone: string;

  // who connected this number: its conversations go to that person (null = shared, managed by the administrator)
  @ForeignKey(() => User)
  @Column
  ownerId: number;

  // C-03 (ESP-021 2C): the number read from the phone when the QR connection opened, and since when
  @Column
  pairedNumber: string;

  @Column(DataType.DATE)
  pairedAt: Date;

  // a personal number that also works as an attendance number: the AI agent answers first instead of the conversation going to the owner
  @Default(false)
  @Column
  aiFirst: boolean;

  // K10: when a person finalizes a conversation of this number, the satisfaction survey (0 to 10) goes to the contact (CrmServices/Nps)
  @Default(false)
  @Column
  npsOnClose: boolean;

  // what the number is for: "atendimento" (the consultants: enrollment and sales), "tutoria" (the tutors of the enrolled students),
  // or null (general). Each side has its own conversations and its own "carteira" (see ConnectionTeam)
  @Column
  team: string;

  @Column
  historyImportedAt: Date;

  // JSON of the last full copy (services/WbotServices/ImportHistoryService HistoryReport): phoneTotal, chats, empty, failed...
  @Column(DataType.TEXT)
  historyReport: string;

  // ESP-016: what this number brings from the phone (services/WbotServices/HistoryChoice): null = nobody chose yet (nothing old is copied),
  // "none" = only the new messages, "days" = the conversations of the last `historyDays` days (0 = everything the phone gives)
  @Column(DataType.STRING(10))
  historyMode: string;

  @Column
  historyDays: number;

  // whether the AI reads the conversations copied from this phone (the administrator's switch of the readings still decides above it)
  @Default(false)
  @Column
  historyAiReading: boolean;

  @Column
  historyChoiceBy: number;

  @Column
  historyChoiceAt: Date;

  @BelongsTo(() => User, "ownerId")
  owner: User;

  // off | selected | all: which WhatsApp groups become conversations (new numbers bring all of them, like the app)
  @Default("all")
  @Column
  groupsMode: string;

  @Column(DataType.TEXT)
  allowedGroups: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @HasMany(() => Ticket)
  tickets: Ticket[];

  @BelongsToMany(() => Queue, () => WhatsappQueue)
  queues: Array<Queue & { WhatsappQueue: WhatsappQueue }>;

  @HasMany(() => WhatsappQueue)
  whatsappQueues: WhatsappQueue[];

  // never leak channel credentials to the browser
  toJSON(): any {
    const data: any = super.toJSON();
    data.config = maskConfig(data.config);
    return data;
  }
}

export default Whatsapp;
