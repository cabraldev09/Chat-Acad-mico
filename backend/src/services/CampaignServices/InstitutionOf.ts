// A campaign that predates university assignment has no institutionId: it belongs to the university that was the default when
// the feature was introduced (docs/UNIVERSIDADES.md, "Dados antigos"), the same rule used when a campaign is duplicated.
export const withInstitution = <T extends { institutionId?: number | null }>(row: T, legacyId: number | null): T & { institutionId: number | null } => ({
  ...row,
  institutionId: row.institutionId || legacyId || null
});
