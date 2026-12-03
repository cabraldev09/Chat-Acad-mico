import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, AllowNull, ForeignKey, BelongsTo } from "sequelize-typescript";

import Course from "./Course";
import Polo from "./Polo";

// A course and a format (ead | semipresencial) a polo may sell. A polo with no row sells everything (opt-in, see PoloServices/Offers).
@Table
class PoloCourseOffer extends Model<PoloCourseOffer> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Polo)
  @AllowNull(false)
  @Column
  poloId: number;

  @BelongsTo(() => Polo)
  polo: Polo;

  @ForeignKey(() => Course)
  @AllowNull(false)
  @Column
  courseId: number;

  @BelongsTo(() => Course)
  course: Course;

  // ead | semipresencial
  @AllowNull(false)
  @Column
  modality: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default PoloCourseOffer;
