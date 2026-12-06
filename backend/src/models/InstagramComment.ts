import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// A comment on a post of an Instagram connection, as the webhook brought it (see migrations/20270304000001-instagram-comments.ts)
@Table
export default class InstagramComment extends Model<InstagramComment> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column whatsappId: number;
  @Column commentId: string;
  @Column mediaId: string;
  @Column fromId: string;
  @Column username: string;
  @Column(DataType.TEXT) text: string;
  @Default("none") @Column hideStatus: string;
  @Column hiddenReason: string;
  // the answers from the screen "Comentários" (migrations/20270304000003-instagram-comment-replies.ts)
  @Column(DataType.TEXT) publicReply: string;
  @Column publicReplyAt: Date;
  @Column privateReplyAt: Date;
  @Column repliedBy: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
