import { Table, Column, CreatedAt, UpdatedAt, Model, PrimaryKey, DataType } from "sequelize-typescript";

// the values of a plan saved by the owner of the resale (null = "sob medida")
@Table
class ResellerPlan extends Model<ResellerPlan> {
  @PrimaryKey
  @Column(DataType.STRING(16))
  planId: string;

  @Column monthlyCents: number;
  @Column setupCents: number;
  @Column extraUserCents: number;
  @Column users: number;
  @Column polos: number;
  @Column qr: number;
  @Column official: number;
  @Column aiCredits: number;
  @Column updatedBy: number;

  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}

export default ResellerPlan;
