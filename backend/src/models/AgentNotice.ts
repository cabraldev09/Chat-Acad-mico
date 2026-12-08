import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType } from "sequelize-typescript";

// Aviso geral para os agentes de IA (Agentes de IA > Avisos gerais): um fato do momento que a IA usa quando a pessoa pergunta sobre o
// assunto ("o sistema de provas está fora do ar até as 18h"). Vale de startsAt a endsAt (no máximo 72 horas), para os polos de poloIds
// (null = todos) e, quando há mais de uma universidade, só para a de institutionId (null = todas). Ver services/AiServices/AgentNotices.
@Table({ tableName: "AgentNotices" })
class AgentNotice extends Model<AgentNotice> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.STRING(500))
  text: string;

  @Column(DataType.JSONB)
  poloIds: number[] | null;

  @Column
  institutionId: number;

  @Column
  startsAt: Date;

  @Column
  endsAt: Date;

  // "Encerrar agora": endsAt passes to that moment and this keeps when and who
  @Column
  endedAt: Date;

  @Column
  endedBy: number;

  @Column
  createdBy: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AgentNotice;
