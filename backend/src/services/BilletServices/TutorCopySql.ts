// The result of one "apagar para mim" moment, merged into the marks IN the database (N-b): writing the whole object read before let two
// moments of the same row, settled together, erase each other's mark (and the erased moment was then tried again). On its own module,
// without the database, so the e2e runs this same text against Postgres.
export const SETTLE_TUTOR_COPY_SQL = `UPDATE "BilletSends" SET "tutorCopyTries" = COALESCE("tutorCopyTries", '{}'::jsonb) || jsonb_build_object(CAST(:moment AS text), CAST(:result AS text)),
    "tutorCopyRemovedAt" = CASE WHEN :result = 'ok' THEN NOW() ELSE "tutorCopyRemovedAt" END,
    "tutorCopyRemoveError" = CASE WHEN :result = 'ok' THEN NULL ELSE CAST(:error AS varchar) END,
    "updatedAt" = NOW()
  WHERE id = :id`;
