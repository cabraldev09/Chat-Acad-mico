import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt } from "sequelize-typescript";

// ESP-021, Parte 1 (2A): one import of the relation of the SIAA (WACDREL19) of a polo in a cycle. Counts only (never a name or a cell).
@Table({ tableName: "BilletImports" })
export default class BilletImport extends Model<BilletImport> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @Column cycleId: number;
  @Column poloId: number;
  @Column siaaCode: string;
  @Column term: string;
  @Column fileSha256: string;
  @Column(DataType.JSONB) summary: Record<string, any>;
  @Column replacesId: number;
  @Column userId: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
