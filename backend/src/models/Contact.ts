import Model from "./BaseModel";
import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
  AutoIncrement,
  AllowNull,
  Unique,
  Default,
  HasMany,
  BelongsToMany,
  DataType
} from "sequelize-typescript";
import { publicPicUrl } from "../helpers/PicUrl";
import ContactCustomField from "./ContactCustomField";
import Ticket from "./Ticket";
import Tag from "./Tag";
import ContactTag from "./ContactTag";

@Table
class Contact extends Model<Contact> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column
  name: string;

  @Unique
  @Column
  number: string;

  @Unique
  @Column
  lid: string;

  @AllowNull(false)
  @Default("")
  @Column
  email: string;

  // WhatsApp's own picture links expire, so pictures are saved on our side and stored as a relative path;
  // anything that starts with http (not saved yet) is returned untouched
  @Column(DataType.TEXT)
  get profilePicUrl(): string | null {
    return publicPicUrl(this.getDataValue("profilePicUrl"));
  }

  set profilePicUrl(value: string | null) {
    this.setDataValue("profilePicUrl", value);
  }

  @Column
  picCheckedAt: Date;

  @Default(false)
  @Column
  isGroup: boolean;

  @Default("whatsapp")
  @Column
  channel: string;

  // person | group | channel | business: channels and communities are not customers
  @Default("person")
  @Column
  kind: string;

  // the community this group belongs to (WhatsApp id of the community), when known
  @Column
  parentGroupId: string;

  // parent (the community itself) | announcement (its notices group) | member (a group inside it); null = not in a community
  @Column
  communityRole: string;

  // WhatsApp id of the community this belongs to (for the parent, its own id)
  @Column
  communityId: string;

  // only administrators can write and this number is not one: the composer is locked
  @Column
  readOnly: boolean;

  // does not need an answer (notices, broadcasts): out of the "no answer" list
  @Default(false)
  @Column
  noReply: boolean;

  // belongs to the team (with or without a login): never counted in statistics or the CRM funnel
  @Default(false)
  @Column
  isStaff: boolean;

  // a friend or family member who wrote to the system: like the team, out of the statistics and the CRM funnel
  @Default(false)
  @Column
  isPersonal: boolean;

  // blocked by the team (spam): what the person sends is kept, but makes no notice, no robot, no AI and no new conversation
  // (InboundServices/BlockedInbound); campaigns skip the contact (SafetyServices/SendGuard)
  @Column
  blockedAt: Date;

  // who blocked it
  @Column
  blockedBy: number;

  // asked to stop receiving mass messages
  @Default(false)
  @Column
  optOut: boolean;

  @Column
  optOutAt: Date;

  // consent to receive messages (registered, see migration 20261222000005): when, and how (form | inbound | import | manual)
  @Column
  consentAt: Date;

  @Column
  consentSource: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @HasMany(() => Ticket)
  tickets: Ticket[];

  @HasMany(() => ContactCustomField)
  extraInfo: ContactCustomField[];

  @BelongsToMany(() => Tag, () => ContactTag)
  tags: Tag[];
}

export default Contact;
