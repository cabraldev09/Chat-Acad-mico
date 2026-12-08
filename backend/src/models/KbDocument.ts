import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, AllowNull, Default, ForeignKey, HasMany
} from "sequelize-typescript";

import AiAgent from "./AiAgent";
import KbChunk from "./KbChunk";

@Table
class KbDocument extends Model<KbDocument> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  title: string;

  // doc | faq
  @Default("doc")
  @Column
  kind: string;

  // texto | arquivo | url
  @Default("texto")
  @Column
  source: string;

  @Column(DataType.TEXT)
  keywords: string;

  // the subject ("institutional/tutoring", "courses/12/overview"): a question is answered from its subject, not from every document
  @Column
  topic: string;

  @Column
  courseId: number;

  // only for a FAQ answered without the AI: what happens after the answer (responder | transferir | encerrar; empty = responder) and the
  // sector that receives the conversation when it is passed on (Secretaria, Financeiro, Comercial, Tutoria; see AiServices/FaqAction)
  @Column
  faqAction: string;

  @Column
  faqSector: string;

  @AllowNull(false)
  @Column(DataType.TEXT({ length: "long" }))
  content: string;

  @ForeignKey(() => AiAgent)
  @Column
  agentId: number;

  @HasMany(() => KbChunk, { onDelete: "CASCADE", hooks: true })
  chunks: KbChunk[];

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default KbDocument;
