import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// ESP-021 2C: one slip of an approved batch to one student by one channel, kept in the database (the queue survives a restart)
@Table({ tableName: "BilletSends" })
export default class BilletSend extends Model<BilletSend> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column batchId: number;
  @Column billetId: number;
  @Column studentId: number;
  @Column poloId: number;
  @Default("whatsapp") @Column channel: string;
  @Column tutorId: number;
  @Column whatsappId: number;
  @Column contactId: number;
  // na_fila | enviando | enviado | entregue | lido | falhou | sem_canal | cancelado | nao_enviado
  @Default("na_fila") @Column status: string;
  @Column reason: string;
  @Column variant: number;
  @Column providerMsgId: string;
  @Default(0) @Column attempts: number;
  @Column nextAttemptAt: Date;
  @Column sendingAt: Date;
  @Column sentAt: Date;
  @Column deliveredAt: Date;
  @Column readAt: Date;
  @Column error: string;
  @Column(DataType.JSONB) tutorCopyTries: Record<string, string>;
  @Column tutorCopyRemovedAt: Date;
  @Column tutorCopyRemoveError: string;
  @Column(DataType.DATEONLY) dueDate: string;
  @Column kind: string;
  @Column optOutAt: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
