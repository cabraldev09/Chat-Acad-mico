// A number a person turned off on purpose (or deleted) is not opened again by a new try that was already waiting.
export const stillWanted = <T extends { disconnectedAt?: Date | null }>(row: T | null | undefined): row is T => !!row && !row.disconnectedAt;

// the last step of a new try: read the row again (the person may have turned it off during the wait) and only then open it
export const reopenIfWanted = async <T extends { disconnectedAt?: Date | null }>(find: () => Promise<T | null>, open: (row: T) => void): Promise<void> => {
  const fresh = await find();
  if (stillWanted(fresh)) open(fresh);
};
