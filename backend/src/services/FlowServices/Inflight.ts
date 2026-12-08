// A run is being advanced (an AI turn can take seconds): a message that arrives meanwhile waits for it instead of touching a run that
// is not saved yet.
export const inflight = new Set<number>();

// a message that arrives while the run is advanced (its block not saved yet) waits a moment for it: a tap on a button sent a moment ago
// must reach the block that asked, never be dropped (an AI turn that takes longer goes on with the burst answered right after)
export const settleInflight = async (ticketId: number, maxMs = 8000, has: (id: number) => boolean = id => inflight.has(id)): Promise<boolean> => {
  const end = Date.now() + maxMs;
  while (has(ticketId) && Date.now() < end) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise(r => setTimeout(r, 100));
  }
  return !has(ticketId);
};
