import { Op } from "sequelize";

import AutomationTrigger from "../../models/AutomationTrigger";
import Whatsapp from "../../models/Whatsapp";
import Queue from "../../models/Queue";
import { managerIdsOfPolos, notify } from "../NotificationServices/Notify";
import { logger } from "../../utils/logger";

// A2 "Conexão caiu" (ui_v2_automacoes; Segurança C-1). Every minute (workers/FlowSchedules): a connection that has been down for the minutes of
// the trigger tells its owner and the management of its polos (the administration and the coordination of the polos of its queues), ONCE
// PER FALL. No flow runs. The notice has the name of the connection and the link of Conexões, never its number. The mark of each fall is
// kept in the database: the key of the notice carries the moment the connection went down (statusSince), so a restart does not repeat it
// and a new fall is a new notice.
export const DOWN_STATUSES = ["DISCONNECTED", "TIMEOUT"];

const minutesOf = (raw: unknown): number => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 2 && n <= 120 ? n : 5;
};

// the triggers that should speak now about this connection (pure, tested without the database)
export const dueFor = <T extends { id: number; config: Record<string, any> }>(w: { id: number; status: string; statusSince: Date | string | null }, triggers: T[], now = Date.now()): T[] => {
  if (!DOWN_STATUSES.includes(String(w.status)) || !w.statusSince) return [];
  const down = (now - new Date(w.statusSince).getTime()) / 60000;
  return triggers.filter(t => (!t.config.whatsappId || Number(t.config.whatsappId) === Number(w.id)) && down >= minutesOf(t.config.minutes));
};

const parse = (raw: string): Record<string, any> => {
  try { return JSON.parse(raw || "{}"); } catch (e) { return {}; }
};

export const runConnectionDownTriggers = async (): Promise<number> => {
  const triggers = (await AutomationTrigger.findAll({ where: { event: "connection.down", active: true } as any })).map(t => ({ row: t, id: t.id, config: parse(t.config) }));
  if (!triggers.length) return 0;
  const down = await Whatsapp.findAll({ where: { status: { [Op.in]: DOWN_STATUSES } } as any, attributes: ["id", "name", "status", "statusSince", "ownerId"] });
  let sent = 0;
  for (const w of down) {
    const due = dueFor(w as any, triggers);
    if (!due.length) continue;
    // eslint-disable-next-line no-await-in-loop
    const queues = await Queue.findAll({ include: [{ model: Whatsapp, as: "whatsapps", where: { id: w.id }, attributes: [] }] as any, attributes: ["id", "poloId"] }).catch(() => [] as Queue[]);
    // eslint-disable-next-line no-await-in-loop
    const people = [...(await managerIdsOfPolos(queues.map(q => q.poloId))), ...(w.ownerId ? [w.ownerId] : [])];
    const since = new Date(w.statusSince).getTime();
    for (const t of due) {
      // eslint-disable-next-line no-await-in-loop
      const n = await notify(people, {
        kind: "connection_down",
        level: "warning",
        title: `A conexão “${String(w.name || "").slice(0, 60)}” caiu`,
        body: "Ela está fora há alguns minutos. Abra Conexões para reconectar.",
        link: "/connections",
        dedupeKey: `connection_down:${t.id}:${w.id}:${since}`
      });
      if (n) {
        sent += n;
        // eslint-disable-next-line no-await-in-loop
        await t.row.update({ runCount: t.row.runCount + 1, lastRunAt: new Date() }).catch((err: unknown) => logger.warn(`connection down trigger ${t.id}: ${err}`));
      }
    }
  }
  return sent;
};
