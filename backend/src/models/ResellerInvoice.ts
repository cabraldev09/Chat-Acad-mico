import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType } from "sequelize-typescript";

// ESP-018: the monthly invoice of one client (monthly fee + platform fees "a faturar" - credits), charged in the reseller's Efí account
@Table({ tableName: "ResellerInvoices" })
class ResellerInvoice extends Model<ResellerInvoice> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column(DataType.STRING(30)) slug: string;
  @Column(DataType.STRING(7)) mes: string;
  @Column polos: number;
  @Column(DataType.DECIMAL(10, 2)) mensalidade: number;
  @Column(DataType.DECIMAL(10, 2)) aFaturar: number;
  @Column(DataType.DECIMAL(10, 2)) creditos: number;
  @Column(DataType.DECIMAL(10, 2)) total: number;
  @Column(DataType.STRING(12)) status: string;
  @Column(DataType.DATEONLY) dueDate: string;
  @Column(DataType.STRING(40)) chargeId: string;
  @Column(DataType.TEXT) billetLink: string;
  @Column(DataType.STRING(80)) barcode: string;
  @Column(DataType.TEXT) pixCopiaECola: string;
  @Column paidAt: Date;
  @Column warnedAt: Date;
  @Column suspendSuggestedAt: Date;
  @Column suspendedAt: Date;
  @Column(DataType.TEXT) lastError: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
export default ResellerInvoice;
