import { Op } from "sequelize";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import Pipeline from "../../models/Pipeline";
import StageAutomation from "../../models/StageAutomation";
import User from "../../models/User";
import { resolveStage } from "../CommercialServices/Pipeline";
import { logger } from "../../utils/logger";

// The funnel's ready-made automations (decision of the owner, 08/12): when a lead stays too long in a key column, a task for its owner.
// Only tasks: nothing is sent to the lead and nothing moves by itself. They are ordinary triggers of the "Automatizar" grid (StageAutomations:
// "depois de N dias na etapa"), so the management sees, changes or turns off each one there. Installed ONCE per funnel: one the management
// deleted does not come back (the funnels already done are kept in the setting crm_funnel_pack). A lead already in the column when the
// pack is installed is not touched (a trigger runs on the next entry). Made by the first administrator: no polo limit.
export const PACK_SETTING = "crm_funnel_pack";
const DAY = 24 * 60;
export const PACK = [
  { key: "qualified", stage: "qualified", days: 2, title: "Enviar a proposta", type: "proposta", priority: "high", note: "O lead está qualificado há 2 dias. Envie a proposta ou registre o que falta." },
  { key: "ready_for_proposal", stage: "ready_for_proposal", days: 2, title: "Enviar a proposta", type: "proposta", priority: "high", note: "Pronto para a proposta há 2 dias." },
  { key: "waiting_transcript", stage: "waiting_transcript", days: 3, title: "Cobrar o histórico", type: "documentos", priority: "normal", note: "O histórico não chegou em 3 dias. Lembre o lead de enviar." },
  { key: "enrollment_in_progress", stage: "enrollment_in_progress", days: 2, title: "Concluir a matrícula", type: "matricula", priority: "high", note: "A matrícula está em andamento há 2 dias. Veja o que falta para concluir." },
  { key: "no_response", stage: "no_response", days: 7, title: "Última tentativa antes de encerrar", type: "whatsapp", priority: "normal", note: "Sem resposta há 7 dias. Faça uma última tentativa; sem retorno, encerre com o motivo." },
  { key: "in_service", stage: "in_service", days: 5, title: "Definir o próximo passo", type: "outro", priority: "normal", note: "Em atendimento há 5 dias sem avançar. Combine o próximo passo com o lead." }
] as const;

const readDone = async (): Promise<number[]> => {
  try {
    const v = JSON.parse(await getSetting(PACK_SETTING, "[]"));
    return Array.isArray(v) ? v.map(Number).filter(Boolean) : [];
  } catch {
    return [];
  }
};

// installs the pack in every active funnel that does not have it yet; returns how many triggers were made
export const installFunnelPack = async (): Promise<number> => {
  const done = await readDone();
  const pipelines = await Pipeline.findAll({ where: { active: true, ...(done.length ? { id: { [Op.notIn]: done } } : {}) } as any, attributes: ["id", "isDefault"], order: [["id", "ASC"]] });
  if (!pipelines.length) return 0;
  const admin = await User.findOne({ where: { profile: "admin" } as any, order: [["id", "ASC"]], attributes: ["id"] });
  if (!admin) return 0;
  let made = 0;
  for (const p of pipelines) {
    for (const item of PACK) {
      // eslint-disable-next-line no-await-in-loop
      const stageId = await resolveStage(item.stage, p.isDefault ? null : p.id);
      if (!stageId) continue;
      // eslint-disable-next-line no-await-in-loop
      const same = await StageAutomation.findOne({ where: { stageId, action: "create_task", params: { packKey: item.key } } as any, attributes: ["id"] });
      if (same) continue;
      // eslint-disable-next-line no-await-in-loop
      await StageAutomation.create({
        stageId,
        when: "enter",
        delayMinutes: item.days * DAY,
        conditions: {},
        action: "create_task",
        params: { title: item.title, type: item.type, dueMinutes: 120, note: item.note, priority: item.priority, packKey: item.key },
        active: true,
        position: 100,
        createdBy: admin.id
      } as any);
      made += 1;
    }
    done.push(p.id);
  }
  await setSetting(PACK_SETTING, JSON.stringify(done));
  if (made) logger.info(`funnel pack: ${made} automation(s) installed`);
  return made;
};
