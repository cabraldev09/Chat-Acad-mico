import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default, AllowNull } from "sequelize-typescript";

// One link of the links page of a polo; `clicks` is only a counter (who clicked is never kept)
@Table({ tableName: "PoloPageLinks" })
export default class PoloPageLink extends Model<PoloPageLink> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @AllowNull(false) @Column pageId: number;
  // whatsapp | capture | site | custom
  @Default("custom") @Column kind: string;
  @AllowNull(false) @Column label: string;
  @Column url: string;
  @Default(0) @Column position: number;
  @Default(true) @Column active: boolean;
  @Default(0) @Column clicks: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
