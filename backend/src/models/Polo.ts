import Model from "./BaseModel";
import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
  AutoIncrement,
  AllowNull,
  Default,
  HasMany
} from "sequelize-typescript";

import PoloMember from "./PoloMember";
import Queue from "./Queue";

@Table
class Polo extends Model<Polo> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column
  code: string;

  @AllowNull(false)
  @Column
  name: string;

  @Column
  city: string;

  @Column
  state: string;

  @Default(true)
  @Column
  active: boolean;

  // released to enroll the semipresencial courses (health, engineering, teaching)
  @Default(false)
  @Column
  enrollsSemipresencial: boolean;

  // where the students of this polo enroll in a semipresencial course (the nearest released polo)
  @AllowNull(true)
  @Column
  enrollPoloId: number;

  // ESP-021: the contact of the polo for the slips, shown only in the e-mail (on the WhatsApp the number is the polo's own)
  @Column
  financeContact: string;

  // ESP-021: the code of the polo in the SIAA (the title of the relation WACDREL19 brings it); one per polo, set by the administrator
  @Column
  siaaCode: string;

  // the polo's part of the enrollment fee (helpers/FeeSplit): the Wallet ID of its Efí account and its share (0 = none). Set only by the
  // administration (Configurações → Pagamentos) and never sent back whole: the polo screens leave it out
  @Column
  efiPayeeCode: string;

  @Default(0)
  @Column
  efiSplitPct: number;

  // ESP-024 6a (S-1): the ONE official connection (Cloud) the desk of this polo sends the slips by; set by the administrator
  @Column
  billetDeskWhatsappId: number;
  @Column
  billetDeskBy: number;
  @Column
  billetDeskAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @HasMany(() => PoloMember)
  members: PoloMember[];

  @HasMany(() => Queue)
  queues: Queue[];
}

export default Polo;
