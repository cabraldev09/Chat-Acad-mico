import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType, Default } from "sequelize-typescript";

// ESP-016: each choice of the history of a WhatsApp number by QR Code (who, when, what): the audit trail of the copy of a phone.
@Table({ tableName: "WhatsappHistoryChoices" })
class WhatsappHistoryChoice extends Model<WhatsappHistoryChoice> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column
  whatsappId: number;

  // null = the system (the numbers that existed before the choice)
  @Column
  userId: number;

  // "none" (only new messages) | "days"
  @Column(DataType.STRING(10))
  mode: string;

  @Column
  days: number;

  @Default(false)
  @Column
  aiReading: boolean;

  // "conectar" | "trazer" | "alterar" | "migracao"
  @Column(DataType.STRING(20))
  origin: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default WhatsappHistoryChoice;
