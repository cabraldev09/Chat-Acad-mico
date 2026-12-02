import { Op } from "sequelize";

import CampaignShipping from "../models/CampaignShipping";
import MetaWebhookEvent from "../models/MetaWebhookEvent";
import OutboundDelivery from "../models/OutboundDelivery";
import Schedule from "../models/Schedule";
import { todayInAppTz } from "../helpers/AppTime";
import { notifyManagers } from "../services/NotificationServices/Notify";
import { logger } from "../utils/logger";

// What only the screen of Operação showed (someone had to open it to know): sends WhatsApp did not confirm (the system never sends them
// again, a person checks whether the lead got the message) and messages of the Meta that could not be processed after every try. The
// management hears it in the bell, once a day for each kind, with how many there are; what the Meta refused is never retried here.
export interface OperationCounts { uncertain: number; metaFailed: number }
export interface OperationNotice { key: string; title: string; level: "warning" | "urgent"; link: string }

const LINK = "/configuracoes?secao=entregas";
// a send stays "uncertain" a few minutes while the provider answers: only the ones older than this count
const SETTLE_MINUTES = 15;

export const operationNotices = (c: OperationCounts): OperationNotice[] => {
  const out: OperationNotice[] = [];
  if (c.uncertain > 0) {
    out.push({
      key: "uncertain",
      level: c.uncertain >= 10 ? "urgent" : "warning",
      title: `${c.uncertain} ${c.uncertain === 1 ? "envio sem confirmação" : "envios sem confirmação"} do WhatsApp. Confira se a pessoa recebeu antes de enviar de novo.`,
      link: LINK
    });
  }
  if (c.metaFailed > 0) {
    out.push({
      key: "meta_failed",
      level: "urgent",
      title: `${c.metaFailed} ${c.metaFailed === 1 ? "mensagem da Meta não pôde ser processada" : "mensagens da Meta não puderam ser processadas"} depois de todas as tentativas. Confira em Entregas e arquivos.`,
      link: LINK
    });
  }
  return out;
};

export const countOperation = async (now: Date = new Date()): Promise<OperationCounts> => {
  const settled = new Date(now.getTime() - SETTLE_MINUTES * 60000);
  const dayAgo = new Date(now.getTime() - 24 * 3600000);
  const [deliveries, shippings, schedules, metaFailed] = await Promise.all([
    OutboundDelivery.count({ where: { status: "uncertain", createdAt: { [Op.lt]: settled }, [Op.or]: [{ error: null as any }, { error: { [Op.notLike]: "Revisão manual:%" } }] } as any }),
    CampaignShipping.count({ where: { status: "uncertain", updatedAt: { [Op.lt]: settled } } as any }),
    Schedule.count({ where: { status: "uncertain", updatedAt: { [Op.lt]: settled } } as any }),
    MetaWebhookEvent.count({ where: { status: "failed", updatedAt: { [Op.gte]: dayAgo } } as any })
  ]);
  return { uncertain: deliveries + shippings + schedules, metaFailed };
};

let busy = false;
export const tickOperationAlerts = async (): Promise<number> => {
  if (busy) return 0;
  busy = true;
  try {
    const day = todayInAppTz();
    let sent = 0;
    for (const n of operationNotices(await countOperation())) {
      // once a day per kind (dedupeKey): the bell is not filled every five minutes
      if (await notifyManagers({ kind: "operation", level: n.level, title: n.title, link: n.link, dedupeKey: `operation:${n.key}:${day}` })) sent += 1;
    }
    return sent;
  } catch (err) {
    logger.warn(`Alertas de operação: ${(err as Error).message}`);
    return 0;
  } finally {
    busy = false;
  }
};

export const startOperationAlerts = (): void => {
  setTimeout(() => { tickOperationAlerts(); }, 90000).unref?.();
  setInterval(tickOperationAlerts, 5 * 60000).unref?.();
};
