import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, AllowNull, Default
} from "sequelize-typescript";

@Table
class ChatFlow extends Model<ChatFlow> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  name: string;

  @Column
  description: string;

  // null = every connection
  @Column
  whatsappId: number;

  // draft | published
  @Default("draft")
  @Column
  status: string;

  // how a conversation enters the flow: {"type":"first_message"|"keyword"|"any"|"any_message"|"manual","keywords":[]} (FlowServices/Entry)
  @Default('{"type":"first_message"}')
  @Column(DataType.TEXT)
  entry: string;

  // the graph being edited, and the copy people are talking to (set when published)
  @Default('{"nodes":[],"edges":[]}')
  @Column(DataType.TEXT)
  draft: string;

  @Column(DataType.TEXT)
  published: string;

  @Default(0)
  @Column
  version: number;

  @Column(DataType.DATE)
  publishedAt: Date;

  @Column
  createdBy: number;

  // flow = the menu and automations of the chatbot; agent = an AI agent built in blocks (see AiAgent); campaign = the internal flow of a
  // campaign answered by an AI agent (CampaignServices/AgentFlow), never listed among the flows
  @Default("flow")
  @Column
  kind: string;

  // the group of the flow in the list of automations (A5); empty = "Sem grupo"
  @Column
  folder: string;

  // for kind "agent": the AI agent that holds the persona, the model, the knowledge and the limits
  @Column
  agentId: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default ChatFlow;
