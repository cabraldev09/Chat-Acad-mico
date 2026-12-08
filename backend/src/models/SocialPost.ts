import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// A post prepared for a social network (see migrations/20270306000001-social-posts.ts and services/PostServices)
@Table({ tableName: "SocialPosts" })
export default class SocialPost extends Model<SocialPost> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Default("instagram") @Column network: string;
  @Column whatsappId: number;
  // the account of a network that is not a conversation channel (TikTok, SocialAccounts)
  @Column accountId: number;
  @Default("image") @Column kind: string;
  @Column(DataType.TEXT) caption: string;
  @Column(DataType.TEXT) firstComment: string;
  @Default("[]") @Column(DataType.TEXT) media: string;
  @Default("{}") @Column(DataType.TEXT) options: string;
  @Default("draft") @Column status: string;
  @Column scheduledAt: Date;
  @Column publishedAt: Date;
  @Column externalId: string;
  @Column permalink: string;
  @Column error: string;
  @Default("none") @Column firstCommentStatus: string;
  @Default(0) @Column attempts: number;
  @Column nextAttemptAt: Date;
  @Column claimedAt: Date;
  @Default("{}") @Column(DataType.TEXT) progress: string;
  // the comment automation of the post (JSON: keywords, publicReplies, dmText, flowId) and the trigger created when it went out
  @Column(DataType.TEXT) automation: string;
  @Column triggerId: number;
  @Column poloId: number;
  @Column createdBy: number;
  // the posts born from the same publication (one per network), see migrations/20270323000001-social-post-groups.ts
  @Column groupId: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
