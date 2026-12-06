import Model from "./BaseModel";
import { Table, Column, CreatedAt, UpdatedAt, PrimaryKey, AutoIncrement, DataType, Default, AllowNull } from "sequelize-typescript";

// A task of the daily routine (Configurações > Rotina e tarefas padrão): every day the worker DailyRoutine gives it, as a task with no
// lead, to each person it targets (see workers/DailyRoutine)
@Table
class TaskTemplate extends Model<TaskTemplate> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column(DataType.STRING(160))
  title: string;

  @Column(DataType.TEXT)
  note: string | null;

  @Default("outro")
  @Column(DataType.STRING(20))
  type: string;

  // high | normal | low
  @Default("normal")
  @Column(DataType.STRING(10))
  priority: string;

  // "HH:MM" in the company time zone
  @Default("09:00")
  @Column(DataType.STRING(5))
  dueTime: string;

  @Default([])
  @Column(DataType.JSONB)
  roles: string[];

  @Default([])
  @Column(DataType.JSONB)
  userIds: number[];

  @Default([])
  @Column(DataType.JSONB)
  poloIds: number[];

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  @Default(0)
  @Column(DataType.INTEGER)
  position: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default TaskTemplate;
