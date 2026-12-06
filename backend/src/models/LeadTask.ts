import Model from "./BaseModel";
import {
  AfterCreate,
  AfterUpdate,
  AfterSave,
  AfterDestroy,
  Table,
  Column,
  DataType,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
  AutoIncrement,
  Default,
  AllowNull,
  ForeignKey,
  BelongsTo,
  BelongsToMany,
  HasMany
} from "sequelize-typescript";

import Lead from "./Lead";
import User from "./User";

@Table
class LeadTask extends Model<LeadTask> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  title: string;

  // what the person wrote so as not to forget (shown on the card of the CRM and in the conversation)
  @Column(DataType.TEXT)
  note: string;

  // ligar | whatsapp | email | visita | proposta | documentos | outro
  @Default("ligar")
  @Column
  type: string;

  @AllowNull(false)
  @Column
  dueAt: Date;

  @Column
  doneAt: Date;

  @Column
  notifiedAt: Date;

  // who ticked it
  @ForeignKey(() => User)
  @Column
  doneById: number;

  @BelongsTo(() => User, "doneById")
  doneBy: User;

  // null only for a task of the daily routine (kind "routine", workers/DailyRoutine): it is about the day, not a lead
  @ForeignKey(() => Lead)
  @Column
  leadId: number;

  @BelongsTo(() => Lead)
  lead: Lead;

  @ForeignKey(() => User)
  @Column
  userId: number;

  @BelongsTo(() => User, "userId")
  user: User;

  @Column
  automationKey: string;

  // what the task is: manual | handoff | proposal | transcript | callback | billet | onboarding | onboarding_late | followup | nps |
  // retention | flow | referral | upsell. The automatic ones close by themselves when what they ask for happens (CrmServices/TaskLifecycle).
  @Default("manual")
  @Column
  kind: string;

  // high | normal | low
  @Default("normal")
  @Column
  priority: string;

  // the conversation it is about (opens straight from the task list)
  @Column
  ticketId: number;

  @Column
  createdById: number;

  // why it closed: done (a person ticked it) | replied | transcript_received | paid | onboarding_done | lead_won | lead_lost
  @Column
  closedReason: string;

  @AfterSave
  @AfterDestroy
  static async syncFollowUp(task: LeadTask, options: any): Promise<void> {
    const { syncLeadFollowUp } = await import("../services/CrmServices/Tasks");
    await syncLeadFollowUp(task.leadId, options?.transaction);
  }

  // the integrations hear of a new task and of a task done (webhooks task.created / task.done), whatever created or closed it
  @AfterCreate
  static async webhookCreated(task: LeadTask): Promise<void> {
    // the routine of the team (no lead) is internal: the integrations hear only of the tasks of the leads
    if (!task.leadId) return;
    const { default: dispatchWebhook } = await import("../services/WebhookServices/DispatchWebhook");
    await dispatchWebhook("task.created", LeadTask.payloadOf(task)).catch(() => undefined);
  }

  @AfterUpdate
  static async webhookDone(task: LeadTask): Promise<void> {
    if (!task.leadId) return;
    if (!task.changed("doneAt") || !task.doneAt || task.previous("doneAt")) return;
    const { default: dispatchWebhook } = await import("../services/WebhookServices/DispatchWebhook");
    await dispatchWebhook("task.done", LeadTask.payloadOf(task)).catch(() => undefined);
  }

  static payloadOf(task: LeadTask): Record<string, any> {
    return { id: task.id, leadId: task.leadId, title: task.title, type: task.type, kind: task.kind, dueAt: task.dueAt, doneAt: task.doneAt || null, userId: task.userId || null, closedReason: task.closedReason || null };
  }

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default LeadTask;
