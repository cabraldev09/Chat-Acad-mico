import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// A submission of the public page "/aproveitamento": the daily caps count these rows. The phone is only a hash.
@Table({ tableName: "LeadMagnetSubmissions" })
export default class LeadMagnetSubmission extends Model<LeadMagnetSubmission> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column leadId: number;
  @Column phoneHash: string;
  @Column courseId: number;
  @Column analysisId: number;
  // analyzed | unreadable
  @Column status: string;
  // sent | skipped | failed
  @Column confirmation: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
