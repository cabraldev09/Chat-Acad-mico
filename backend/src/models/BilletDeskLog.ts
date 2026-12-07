import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// ESP-024 6a (S-5): who turned the "secretaria" permission on or off for whom (kind "user"), and who chose the official number of a polo
// (kind "polo"), with the value and the time
@Table({ tableName: "BilletDeskLog" })
export default class BilletDeskLog extends Model<BilletDeskLog> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column kind: string;
  @Column userId: number;
  @Column poloId: number;
  @Column actorId: number;
  @Column value: string;
  @Column at: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
