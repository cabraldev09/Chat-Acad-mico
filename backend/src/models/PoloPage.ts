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
  // Páginas do polo 2.0 (migrations/20270321000001-polo-pages-content.ts): coverUrl = the file name of the cover photo in the uploads folder
  @Column coverUrl: string;
  @Column address: string;
  @Column mapsUrl: string;
  @Column hours: string;
  @Column(DataType.JSONB) highlights: string[];
  @Column(DataType.JSONB) faq: Array<{ q: string; a: string }>;
  @Default(0) @Column views: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;

  @HasMany(() => PoloPageLink, "pageId")
  links: PoloPageLink[];
}
