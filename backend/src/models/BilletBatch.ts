import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// A batch of slips of one polo, approved by the owner before anything goes out (ESP-021, Parte 2). The approval is worth only for the
// content it saw: contentHash (the slips, their PDFs, the contacts and the template); any change takes it back to "rascunho".
@Table({ tableName: "BilletBatches" })
export default class BilletBatch extends Model<BilletBatch> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column cycleId: number;
  @Column poloId: number;
  // mensal | cobranca | lembrete
  @Column kind: string;
  // rascunho | aguardando | aprovado | recusado | enviando | concluido | cancelado | pausado
  @Default("rascunho") @Column status: string;
  @Column contentHash: string;
  @Column(DataType.JSONB) summary: any;
  @Column templateName: string;
  @Column templateVersion: string;
  @Column scheduledFor: Date;
  @Column submittedBy: number;
  @Column submittedAt: Date;
  @Column decidedBy: number;
  @Column decidedAt: Date;
  @Column decisionNote: string;
  @Column createdBy: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
