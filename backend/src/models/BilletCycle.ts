import Model from "./BaseModel";
import { Table, Column, PrimaryKey, AutoIncrement, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// The slips of one polo in one month (ESP-021): the list of the month, the PDFs imported and the batches come from it.
@Table({ tableName: "BilletCycles" })
export default class BilletCycle extends Model<BilletCycle> {
  @PrimaryKey @AutoIncrement @Column id: number;
  // AAAA-MM
  @Column month: string;
  @Column poloId: number;
  // aberto | fechado
  @Default("aberto") @Column status: string;
  @Column createdBy: number;
  @Column statusImportedAt: Date;
  // 2B: the polo was selected for the sending of the month (nothing at first), by whom and when
  @Default(false) @Column selected: boolean;
  @Column selectedBy: number;
  @Column selectedAt: Date;
  // the semester of the cycle (AAAA/S): the relation of another semester is refused
  @Column term: string;
  @Column termSetBy: number;
  @Column termSetAt: Date;
  // 2C: the channel of the WhatsApp of the slips of this polo and month: qr_tutor (the number of each student's tutor) | oficial
  @Default("qr_tutor") @Column channel: string;
  @Column channelBy: number;
  @Column channelAt: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
