import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType, Default } from "sequelize-typescript";

// an item of a list the management edits: the reasons of loss ("lostReasons") and the sources of the leads ("sources")
@Table
class CrmListItem extends Model<CrmListItem> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.STRING(20))
  list: string;

  // the text itself is what the leads record, so it never changes once created (an item is hidden, not renamed)
  @Column(DataType.STRING(80))
  value: string;

  @Default(0)
  @Column(DataType.INTEGER)
  position: number;

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  // came with the system (the AI and the reports know it): may be hidden, never removed
  @Default(false)
  @Column(DataType.BOOLEAN)
  system: boolean;

  // a reason of loss that asks for a written note (the lead is not lost without it)
  @Default(false)
  @Column(DataType.BOOLEAN)
  requireNote: boolean;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default CrmListItem;
