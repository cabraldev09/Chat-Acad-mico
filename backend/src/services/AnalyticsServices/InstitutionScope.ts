import { AsyncLocalStorage } from "async_hooks";

export interface AnalyticsInstitutionScope { id: number; isDefault: boolean; isLegacy?: boolean }

const instScope = new AsyncLocalStorage<AnalyticsInstitutionScope>();

export const withAnalyticsInstitution = <T>(inst: AnalyticsInstitutionScope | null, fn: () => Promise<T>): Promise<T> =>
  inst ? instScope.run(inst, fn) : fn();

export const analyticsInstitutionId = (): number | null => instScope.getStore()?.id || null;
export const analyticsInstitutionScope = (): AnalyticsInstitutionScope | null => instScope.getStore() || null;
export const currentAnalyticsInstitution = (): AnalyticsInstitutionScope | null => instScope.getStore() || null;

// The university a screen is filtered by, inside a query: every row of `alias` of that university, and the ones with no university of their
// own (NULL) when it is the university of the history. Read with institutionReplacements() (:inst_id, :inst_default, :inst_legacy).
export const inInstitutionSql = (alias: string): string =>
  `(CAST(:inst_id AS INTEGER) IS NULL OR ${alias}.institutionId = :inst_id OR (${alias}.institutionId IS NULL AND :inst_legacy))`;
export const institutionReplacements = (): { inst_id: number | null; inst_default: boolean; inst_legacy: boolean } => {
  const inst = instScope.getStore();
  return { inst_id: inst ? inst.id : null, inst_default: inst ? inst.isDefault : false, inst_legacy: inst ? !!inst.isLegacy : false };
};
