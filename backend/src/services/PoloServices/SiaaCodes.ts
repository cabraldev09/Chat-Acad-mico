import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import Polo from "../../models/Polo";
import { billetsOn } from "../BilletServices/Settings";

// The code of a polo in the SIAA (the same rule as PUT /billet-settings/polo-codes): only digits, 1 to 10, one per polo. It is optional
// when the polo is created; it becomes a pending item only while the area of the slips is on. Only counts leave from here.
export const newSiaaCode = async (raw: unknown): Promise<string | null> => {
  const code = String(raw ?? "").trim();
  if (!code) return null;
  if (!/^[0-9]{1,10}$/.test(code)) throw new AppError("ERR_BILLET_POLO_CODE", 400);
  if (await Polo.count({ where: { siaaCode: code } as any })) throw new AppError("ERR_BILLET_POLO_CODE_TAKEN", 409);
  return code;
};

export const missingSiaaCodes = async (): Promise<number> =>
  (await billetsOn()) ? Polo.count({ where: { active: true, [Op.or]: [{ siaaCode: null }, { siaaCode: "" }] } as any }) : 0;
