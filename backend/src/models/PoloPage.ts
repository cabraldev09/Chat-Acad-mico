import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default, AllowNull, HasMany } from "sequelize-typescript";

import PoloPageLink from "./PoloPageLink";

// The public pages of a polo: capture (/p/<slug>) and links (/l/<slug>). See migrations/20270302000001-polo-pages.ts
@Table({ tableName: "PoloPages" })
export default class PoloPage extends Model<PoloPage> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @AllowNull(false) @Column poloId: number;
  @Column institutionId: number;
  @AllowNull(false) @Column slug: string;
  @AllowNull(false) @Column title: string;
  @Column(DataType.TEXT) intro: string;
  @Column courseId: number;
  @Column color: string;
  @Default(true) @Column captureEnabled: boolean;
  @Default(true) @Column linksEnabled: boolean;
  @Default(false) @Column welcomeEnabled: boolean;
  @Column welcomeTemplate: string;
  @Default("pt_BR") @Column welcomeLanguage: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;

  @HasMany(() => PoloPageLink, "pageId")
  links: PoloPageLink[];
}
