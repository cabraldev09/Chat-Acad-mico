import Model from "./BaseModel";
import {
  Table,
  Column,
  DataType,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
  AutoIncrement
} from "sequelize-typescript";

@Table
class QuickAnswer extends Model<QuickAnswer> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.TEXT)
  shortcut: string;

  @Column(DataType.TEXT)
  message: string;

  // an optional file (image, audio, video or PDF) sent with the text as its caption: the stored name under the public folder,
  // the real type read from the content, and the name shown to the team (QuickAnswerService/QuickAnswerMedia)
  @Column
  mediaPath: string;

  @Column
  mediaType: string;

  @Column
  mediaName: string;

  // who made it (null: the management's)
  @Column
  userId: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default QuickAnswer;
