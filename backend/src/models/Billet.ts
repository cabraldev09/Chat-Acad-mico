import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// One slip (ESP-021): the PDF the institution issued in the SIAA, kept in the private folder of the slips under a name with no RGM and
// no name, and what the CRM read in it (RGM, amount, due date) and checked against the student of the cycle.
@Table({ tableName: "Billets" })
export default class Billet extends Model<Billet> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column cycleId: number;
  @Column poloId: number;
  @Column studentId: number;
  // mensal | cobranca
  @Default("mensal") @Column kind: string;
  @Column filePath: string;
  @Column fileSha256: string;
  @Column pdfRgm: string;
  @Column pdfAmountCents: number;
  @Column(DataType.DATEONLY) pdfDueDate: string;
  // ok | conferir | bloqueado
  @Default("conferir") @Column checkStatus: string;
  @Column checkReason: string;
  @Column noBilletReason: string;
  @Column confirmedBy: number;
  @Column confirmedAt: Date;
  @Column chargedBy: number;
  @Column chargedAt: Date;
  @Column purgedAt: Date;
  // when the file was last saved (G-02: the PDF goes N days after max(due date, last send, this))
  @Column pdfSavedAt: Date;
  // who reopened a slip whose PDF had been erased (a new PDF attached by the administrator), and when
  @Column pdfReopenedBy: number;
  @Column pdfReopenedAt: Date;
  // ESP-024 (1a): the state of payment. nao_verificado (default) | pago_informado (valid for 14 days) | pago (only with a recorded payment).
  // "Vencido" is derived from the calendar, never kept.
  @Default("nao_verificado") @Column payStatus: string;
  @Column(DataType.DATEONLY) paidAt: string;
  // manual | planilha | tela
  @Column paidSource: string;
  @Column paidBy: number;
  @Column paidNote: string;
  @Column paidInformedUntil: Date;
  @Column canceledAt: Date;
  @Column canceledBy: number;
  @Column canceledReason: string;
  // "em análise": the administrator holds the slip (blocks the sending and the reminder)
  @Column holdAt: Date;
  @Column holdBy: number;
  @Column holdReason: string;
  @Column supersededById: number;
  @Column replacesBilletId: number;
  @Column createdBy: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
