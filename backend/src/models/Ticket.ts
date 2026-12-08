import Model from "./BaseModel";
import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
  ForeignKey,
  BelongsTo,
  HasMany,
  BelongsToMany,
  AutoIncrement,
  Default,
  DataType,
  BeforeCreate
} from "sequelize-typescript";

import Contact from "./Contact";
import Message from "./Message";
import Queue from "./Queue";
import User from "./User";
import Whatsapp from "./Whatsapp";
import Tag from "./Tag";
import TicketTag from "./TicketTag";

@Table
class Ticket extends Model<Ticket> {
  // the university of the conversation: the one of the number it came through (helpers/Institution)
  @Column
  institutionId: number;

  @BeforeCreate
  static async setInstitution(ticket: Ticket): Promise<void> {
    if (ticket.institutionId) return;
    const { institutionIdForWhatsapp } = await import("../helpers/Institution");
    ticket.institutionId = (await institutionIdForWhatsapp(ticket.whatsappId)) as number;
  }

  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column({ defaultValue: "pending" })
  status: string;

  @Column
  unreadMessages: number;

  @Column
  lastMessage: string;

  // kind of that message (chat, image, audio...) and, in groups, who wrote it: the list previews it like WhatsApp
  @Column
  lastMessageType: string;

  @Column
  lastMessageAuthor: string;

  // when that message was written: the list is ordered by it, like WhatsApp
  @Column(DataType.DATE(6))
  lastMessageAt: Date;

  @Default(false)
  @Column
  isGroup: boolean;

  // pinned at the top of the phone's WhatsApp (kept up to date by the connection)
  @Default(false)
  @Column
  waPinned: boolean;

  // the last activity of this chat as WhatsApp shows it (the list is ordered like the phone's)
  @Column(DataType.DATE(6))
  waChatTimestamp: Date;

  @Column
  closedAt: Date;

  @Column
  firstResponseAt: Date;

  // set while the conversation is archived; a new message from the contact clears it
  @Column
  archivedAt: Date;

  // rolling summary of the AI conversation, number of AI answers and what it has collected so far
  @Column(DataType.TEXT)
  aiSummary: string;

  @Default(0)
  @Column
  aiTurns: number;

  @Column(DataType.JSON)
  aiSlots: any;

  // how many offensive messages the person sent in this conversation (only the number; see AiServices/Offense)
  @Column
  aiOffenses: number;

  // when the agent asked "Posso ajudar em mais alguma coisa?" to a person who went quiet (workers/AiIdleClose; once per conversation)
  @Column
  aiIdleAskedAt: Date;

  // when the bot last nudged a person who stopped answering (cleared by their next message)
  @Column
  botReminderAt: Date;

  // retakes of the AI agent sent since the person last wrote (cleared with botReminderAt)
  @Default(0)
  @Column
  botReminderCount: number;

  @Column
  slaAlertedMessageId: string;

  @Column
  slaEscalatedMessageId: string;

  @Column
  chatbotNodeId: number;

  @Default(true)
  @Column
  aiActive: boolean;

  // the campaign this conversation answered, when the campaign chose an AI agent: that agent answers it until campaignUntil
  // (CampaignServices/ReplyAgent)
  @Column
  campaignId: number;

  @Column
  campaignUntil: Date;

  @Column
  outOfHoursSentAt: Date;

  // who attended the conversation before it was closed: a client who comes back goes to them when the CRM names nobody (see ReturningClient)
  @Column
  lastUserId: number;

  // the handoff of the AI agent to the commercial team of the polo (see CommercialServices/Router)
  // which server is answering this conversation right now (see FlowServices/Claim)
  @Column
  aiClaimAt: Date;

  @Column
  handoffAt: Date;

  // who handed this conversation to the AI to qualify: it comes back to this person (see TicketController.ai and the Router)
  @Column
  aiReturnUserId: number;

  @Column
  handoffReason: string;

  @Default(0)
  @Column
  handoffAlerts: number;

  @Column
  handoffAlertedAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @ForeignKey(() => User)
  @Column
  userId: number;

  @BelongsTo(() => User)
  user: User;

  @ForeignKey(() => Contact)
  @Column
  contactId: number;

  @BelongsTo(() => Contact)
  contact: Contact;

  @ForeignKey(() => Whatsapp)
  @Column
  whatsappId: number;

  @BelongsTo(() => Whatsapp)
  whatsapp: Whatsapp;

  @ForeignKey(() => Queue)
  @Column
  queueId: number;

  @BelongsTo(() => Queue)
  queue: Queue;

  // sales | onboarding | support | postsale
  @Default("sales")
  @Column
  segment: string;

  @Column
  leadId: number;

  // the last message and its delivery state, shown in the conversation list
  @Column
  lastMessageId: string;

  @Default(false)
  @Column
  lastMessageFromMe: boolean;

  // the last message of the client marked "Já resolvido" (no answer needed): out of Responder agora until a new message arrives
  @Column
  replyDismissedMessageId: string;

  // the last message the cheap audit of the tutoring already read: the conversation is read again only when something new arrives
  @Column
  tutoringAuditedMessageId: string;

  @Default(0)
  @Column
  lastMessageAck: number;

  // a conversation that existed before the number was connected: kept, but never counted
  @Default(false)
  @Column
  isHistorical: boolean;

  @HasMany(() => Message)
  messages: Message[];

  @BelongsToMany(() => Tag, () => TicketTag)
  tags: Tag[];
}

export default Ticket;
