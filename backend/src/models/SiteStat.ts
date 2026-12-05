import Model from "./BaseModel";
import { Table, Column, DataType, PrimaryKey, AutoIncrement, Default } from "sequelize-typescript";

// How many visits, clicks on "Solicitar demonstração" and requests the public sales page had, per day and origin (utm_source). Only numbers:
// no IP, no cookie, nothing that identifies the person (helpers/SiteForm.ts).
@Table({ timestamps: false })
class SiteStat extends Model<SiteStat> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.DATEONLY)
  day: string;

  @Column(DataType.STRING(20))
  event: string;

  @Column(DataType.STRING(40))
  source: string;

  @Default(0)
  @Column
  count: number;
}

export default SiteStat;
