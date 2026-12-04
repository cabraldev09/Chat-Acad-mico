import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// A template the CRM created or removed on the Meta (ESP-021, 3C): who, when, the name, the category asked, the format of the header and the
// hash of the body. A template of the slips also keeps the text the owner approved. No data of any student.
@Table({ tableName: "TemplateSubmissions" })
export default class TemplateSubmission extends Model<TemplateSubmission> {
  @PrimaryKey @AutoIncrement @Column id: number;
  // create | delete
  @Column action: string;
  @Column name: string;
  @Column category: string;
  @Column headerFormat: string;
  @Column bodyHash: string;
  @Column(DataType.TEXT) approvedText: string;
  @Column approvedBy: string;
  @Column(DataType.DATEONLY) approvedAt: string;
  @Column result: string;
  @Column whatsappId: number;
  @Column userId: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
