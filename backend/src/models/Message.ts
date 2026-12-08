import { signedFileUrl } from "../helpers/SignedFile";
import { metaErrorLine } from "../helpers/MetaErrors";
import Model from "./BaseModel";
import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  DataType,
  PrimaryKey,
  Default,
  BelongsTo,
  ForeignKey
} from "sequelize-typescript";
import Contact from "./Contact";
import Ticket from "./Ticket";

@Table
class Message extends Model<Message> {
  @PrimaryKey
  @Column
  id: string;

  @Default(0)
  @Column
  ack: number;

  @Default(false)
  @Column
  read: boolean;

  @Default(false)
  @Column
  fromMe: boolean;

  @Column(DataType.TEXT)
  body: string;

  // what a voice note said (written down once by the transcription), read by the AI in the turns after
  @Column(DataType.TEXT)
  transcript: string;

  // when the transcription was tried (once per voice note, also when it had no speech): see AiServices/HumanTranscription
  @Column(DataType.DATE)
  transcribeTriedAt: Date;

  @Column(DataType.TEXT)
  get mediaUrl(): string | null {
    // a slip (ESP-021 2C, P-01) never has a signed link: its PDF opens only by the authenticated route
    if ((this as any).getDataValue("financeBilletId")) return null;
    if (this.getDataValue("mediaUrl")) {
      return signedFileUrl(String(this.getDataValue("mediaUrl")), this.id);
    }
    return null;
  }

  @Column
  mediaType: string;

  // the retention policy deleted the file of this message (the transcript of a voice note stays): see SystemServices/ContentRetention
  @Column(DataType.DATE)
  mediaPurgedAt: Date;

  // the retention policy deleted the text, the transcript and the file of this message (the record of the message stays)
  @Column(DataType.DATE)
  bodyPurgedAt: Date;

  @Default(false)
  @Column
  isDeleted: boolean;

  @Default(false)
  @Column
  isEdited: boolean;

  // animated GIF (a looping video)
  @Default(false)
  @Column
  isGif: boolean;

  // forwarded on WhatsApp ("Encaminhada", as on the phone)
  @Default(false)
  @Column
  isForwarded: boolean;

  @Default(false)
  @Column
  starred: boolean;

  // the code the Meta gave when it did not deliver this message (helpers/MetaErrors); null for the other failures
  @Column
  failCode: number;

  // what the failure means and what to do, in Portuguese (never stored: read from the code)
  @Column(DataType.VIRTUAL)
  get failReason(): string | null {
    const code = this.getDataValue("failCode");
    return code ? metaErrorLine(code) : null;
  }

  // who wrote it (helpers/MessageAuthor): a person, 0 for the system, empty when unknown
  @Column
  authorUserId: number;

  @Column(DataType.TEXT)
  reactions: string;

  @CreatedAt
  @Column(DataType.DATE(6))
  createdAt: Date;

  @UpdatedAt
  @Column(DataType.DATE(6))
  updatedAt: Date;

  // ESP-021 2C: a slip sent by the system (the PDF opens only by the authenticated route of the Billet, never a signed link; never forwarded)
  @Column
  financeBilletId: number;

  @ForeignKey(() => Message)
  @Column
  quotedMsgId: string;

  @BelongsTo(() => Message, "quotedMsgId")
  quotedMsg: Message;

  @ForeignKey(() => Ticket)
  @Column
  ticketId: number;

  @BelongsTo(() => Ticket)
  ticket: Ticket;

  @ForeignKey(() => Contact)
  @Column
  contactId: number;

  @BelongsTo(() => Contact, "contactId")
  contact: Contact;
}

export default Message;
