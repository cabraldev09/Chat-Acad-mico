import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, Default
} from "sequelize-typescript";

@Table
class ChatFlowStat extends Model<ChatFlowStat> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column
  flowId: number;

  @Column
  nodeId: string;

  @Default(0)
  @Column
  entered: number;

  // A1: what happened in the block (ok, a warning such as "a person was already attending", or an error), and the last error as a CODE of
  // the closed list in helpers/FlowErrors.ts plus the HTTP status: never free text
  @Default(0)
  @Column
  succeeded: number;

  @Default(0)
  @Column
  warned: number;

  @Default(0)
  @Column
  failed: number;

  @Column
  lastErrorCode: string;

  @Column
  lastErrorStatus: number;

  @Column
  lastErrorAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default ChatFlowStat;
