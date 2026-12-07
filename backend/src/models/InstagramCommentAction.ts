import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// What a "Comentário no Instagram" trigger did with one comment (see migrations/20270226000001-instagram-comment-actions.ts)
@Table
export default class InstagramCommentAction extends Model<InstagramCommentAction> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column whatsappId: number;
  @Column triggerId: number;
  @Column commentId: string;
  @Column mediaId: string;
  @Column fromId: string;
  @Column username: string;
  @Column(DataType.TEXT) text: string;
  @Column(DataType.TEXT) publicReply: string;
  @Default("none") @Column publicStatus: string;
  @Default("none") @Column dmStatus: string;
  @Column error: string;
  @Column flowId: number;
  @Column flowStartedAt: Date;
  // when the trigger asked the person to follow the account (the trigger requires it)
  @Column followAskedAt: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
