import { Table, Column, CreatedAt, UpdatedAt, Model, PrimaryKey, AutoIncrement } from "sequelize-typescript";

// who changed which value of a plan, and when
@Table
class ResellerPlanLog extends Model<ResellerPlanLog> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column planId: string;
  @Column field: string;
  @Column fromValue: string;
  @Column toValue: string;
  @Column actorId: number;

  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}

export default ResellerPlanLog;
