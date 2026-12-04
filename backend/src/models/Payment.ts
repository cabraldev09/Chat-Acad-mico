import Model from "./BaseModel";
import {
  Table,
  Column,
  DataType,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
  AutoIncrement,
  Default,
  AllowNull,
  ForeignKey,
  BelongsTo
} from "sequelize-typescript";
import Lead from "./Lead";
import Proposal from "./Proposal";

@Table
class Payment extends Model<Payment> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Default("efi")
  @Column
  provider: string;

  @Default("matricula")
  @Column
  kind: string;

  @AllowNull(false)
  @Column
  txid: string;

  @Column(DataType.DECIMAL(10, 2))
  amount: number;

  // pending | paid | cancelled | expired
  @Default("pending")
  @Column
  status: string;

  @Column
  description: string;

  @Column(DataType.TEXT)
  pixCopiaECola: string;

  @Column(DataType.TEXT({ length: "long" }))
  qrImage: string;

  @Column(DataType.TEXT)
  locationUrl: string;

  @Column
  expiresAt: Date;

  @Column
  paidAt: Date;

  @Column(DataType.DECIMAL(10, 2))
  paidAmount: number;

  @Column
  endToEndId: string;

  @Column(DataType.TEXT)
  lastError: string;

  // pix (immediate QR) | bolix (boleto with Pix, due date)
  @Default("pix")
  @Column
  method: string;

  @Column
  chargeId: string;

  @Column(DataType.DATEONLY)
  dueDate: string;

  // scheduled charges are created at Efí only on this moment
  @Column
  generateAt: Date;

  @Column(DataType.TEXT)
  barcode: string;

  @Column(DataType.TEXT)
  billetLink: string;

  @Column(DataType.TEXT)
  pdfLink: string;

  @Column
  recipientUserId: number;

  @Column
  recipientCode: string;

  @Column
  splitPct: number;

  // the polo's repasse sent to Efí with this charge (none: 0 and null)
  @Column
  poloId: number;

  @Column
  poloCode: string;

  @Default(0)
  @Column
  poloPct: number;

  @Column
  reminderTaskId: number;

  // ESP-018: the fee of the platform (the reseller) on this charge: percentage, value and how it is collected ("split" | "fatura")
  @Column(DataType.DECIMAL(5, 2))
  platformFeePct: number;

  @Column(DataType.DECIMAL(10, 2))
  platformFeeAmount: number;

  @Column
  platformFeeMode: string;

  // a paid fee that was refunded: the platform fee is not due (a credit in the next invoice)
  @Column(DataType.DATE)
  refundedAt: Date;

  // "efi" (confirmed by the charge at Efí: a credit of the client) or "manual" (marked by the client: shown to the reseller "a conferir", no credit)
  @Column(DataType.STRING(10))
  refundSource: string;

  // commission paid by hand to the consultant when the money stayed with the company (no wallet at payment time)
  @Column(DataType.DATE)
  commissionSettledAt: Date;

  @Column
  commissionSettledBy: number;

  @Column(DataType.TEXT)
  commissionNote: string;

  @ForeignKey(() => Lead)
  @Column
  leadId: number;

  @BelongsTo(() => Lead)
  lead: Lead;

  @ForeignKey(() => Proposal)
  @Column
  proposalId: number;

  @Column
  createdBy: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default Payment;
