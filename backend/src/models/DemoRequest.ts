import Model from "./BaseModel";
import { Table, Column, DataType, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, Default, AllowNull } from "sequelize-typescript";

// A request for a demonstration sent from the public sales page (/site): an institution that wants to know the system. It is NOT a lead:
// it stays out of the enrollment CRM and of every routine that works on leads. Only the administration sees it (Estatísticas → Site).
@Table
class DemoRequest extends Model<DemoRequest> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.STRING(120))
  name: string;

  @Column(DataType.STRING(160))
  institution: string;

  @Column(DataType.STRING(20))
  phone: string;

  @AllowNull(true)
  @Column(DataType.STRING(160))
  email: string;

  @AllowNull(true)
  @Column(DataType.TEXT)
  message: string;

  @Default("direto")
  @Column(DataType.STRING(40))
  source: string;

  // new | contacted | done
  @Default("new")
  @Column(DataType.STRING(20))
  status: string;

  @AllowNull(true)
  @Column(DataType.TEXT)
  note: string;

  @AllowNull(true)
  @Column
  handledBy: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default DemoRequest;
