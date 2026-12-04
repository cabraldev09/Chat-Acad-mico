import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// A text a person accepts (the financial consent of the enrollment form, ESP-021): each version is kept with its hash, and the form records
// the version and the hash of what it showed.
@Table({ tableName: "ConsentTerms" })
export default class ConsentTerm extends Model<ConsentTerm> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column kind: string;
  @Column version: string;
  @Column(DataType.TEXT) text: string;
  @Column hash: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
