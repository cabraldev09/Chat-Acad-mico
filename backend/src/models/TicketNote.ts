import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, ForeignKey, BelongsTo, DataType } from "sequelize-typescript";

import Ticket from "./Ticket";
import User from "./User";
import Lead from "./Lead";

// an internal note of the team inside a conversation (never goes to the client)
@Table
class TicketNote extends Model<TicketNote> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Ticket)
  @Column
  ticketId: number;

  @ForeignKey(() => Lead)
  @Column(DataType.INTEGER)
  leadId: number | null;

  @ForeignKey(() => User)
  @Column(DataType.INTEGER)
  userId: number | null;

  @BelongsTo(() => User)
  user: User;

  @Column(DataType.TEXT)
  body: string;

  // the ids of the teammates called with @, as JSON
  @Column(DataType.TEXT)
  mentions: string | null;

  @Column(DataType.DATE)
  pinnedAt: Date | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default TicketNote;
