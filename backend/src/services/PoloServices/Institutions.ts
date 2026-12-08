import sequelize from "../../database";
import AppError from "../../errors/AppError";
import Institution from "../../models/Institution";
import PoloInstitution from "../../models/PoloInstitution";
import { defaultInstitution } from "../../helpers/Institution";

// The universities a polo serves (PoloInstitutions). A polo always serves at least one: with no row (a polo created before this screen
// saved anything), it is the default university, the same rule as everything that does not say another one. The affiliate portal shows the
// logo of the university when the polo serves exactly one (helpers/PortalBrand.portalBrandForPolo).
export const poloInstitutionIds = async (poloId: number): Promise<number[]> => {
  const rows = await PoloInstitution.findAll({ where: { poloId }, attributes: ["institutionId"], order: [["institutionId", "ASC"]] });
  if (rows.length) return rows.map(r => Number(r.institutionId));
  const fallback = await defaultInstitution();
  return fallback ? [fallback.id] : [];
};

// replaces the whole list of the polo. At least one, every one existing and active (a turned-off university is not offered by a polo).
export const setPoloInstitutions = async (poloId: number, input: unknown): Promise<number[]> => {
  if (!Array.isArray(input) || input.length > 200) throw new AppError("ERR_INVALID_PARAMETER", 400);
  const ids = [...new Set(input.map(Number))];
  if (ids.some(id => !Number.isInteger(id) || id <= 0)) throw new AppError("ERR_INVALID_PARAMETER", 400);
  if (!ids.length) throw new AppError("ERR_POLO_INSTITUTION_REQUIRED", 400);
  const found = await Institution.count({ where: { id: ids, active: true } as any });
  if (found !== ids.length) throw new AppError("ERR_POLO_INSTITUTION_INVALID", 400);
  await sequelize.transaction(async transaction => {
    await PoloInstitution.destroy({ where: { poloId }, transaction });
    await PoloInstitution.bulkCreate(ids.map(institutionId => ({ poloId, institutionId })) as any, { transaction });
  });
  return [...ids].sort((a, b) => a - b);
};
