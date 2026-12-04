import Model from "./BaseModel";
import { Table, Column, PrimaryKey, CreatedAt, UpdatedAt, Default } from "sequelize-typescript";

// ESP-021 2C: the state of one QR number for the slips: paused or not, the gap kept between two slips, the lease of one send at a time
@Table({ tableName: "BilletSenders" })
export default class BilletSender extends Model<BilletSender> {
  @PrimaryKey @Column whatsappId: number;
  // ativo | pausado
  @Default("ativo") @Column state: string;
  @Column pauseReason: string;
  @Column pausedAt: Date;
  @Column resumedBy: number;
  @Column resumedAt: Date;
  @Column resumeNote: string;
  @Column knownNumber: string;
  @Default(0) @Column consecutiveFailures: number;
  @Column lastSentAt: Date;
  @Column nextAllowedAt: Date;
  @Column lockedUntil: Date;
  @Column lockedBy: string;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
