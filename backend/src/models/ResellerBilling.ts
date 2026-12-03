import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType } from "sequelize-typescript";

// ESP-018: what one client of the reseller pays per month (installation of the reseller only)
@Table({ tableName: "ResellerBillings" })
class ResellerBilling extends Model<ResellerBilling> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column(DataType.STRING(30)) slug: string;
  @Column(DataType.STRING(20)) plano: string;
  @Column(DataType.DECIMAL(10, 2)) valorPorPolo: number;
  @Column minimoPolos: number;
  @Column diaVencimento: number;
  @Column(DataType.STRING(160)) pagadorNome: string;
  @Column(DataType.STRING(20)) pagadorDocumento: string;
  @Column(DataType.STRING(160)) pagadorEmail: string;
  // who reads the late notice ({{responsavel}} of the template); empty: the payer's name
  @Column(DataType.STRING(160)) responsavelNome: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
export default ResellerBilling;
