import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// A submission of the capture page of a polo: the daily caps count these rows. The phone is only a hash.
@Table({ tableName: "PoloPageSubmissions" })
export default class PoloPageSubmission extends Model<PoloPageSubmission> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column pageId: number;
  @Column leadId: number;
  @Column phoneHash: string;
  @Default(true) @Column created: boolean;
  // off | sent | skipped | failed
  @Default("off") @Column welcome: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
