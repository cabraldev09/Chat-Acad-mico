// the sign of life of each background task: every cycle that ends says so here; a task that stopped (stuck or failing before the end)
// shows in /health?deep=1, which an external monitor reads
type Beat = { at: number; everyMs: number };
const beats = new Map<string, Beat>();

export const beat = (name: string, everyMs: number, now = Date.now()): void => {
  beats.set(name, { at: now, everyMs });
};

// tasks without a sign of life for more than 3 of their intervals
export const staleWorkers = (now = Date.now()): Array<{ name: string; secondsAgo: number }> =>
  [...beats.entries()]
    .filter(([, b]) => now - b.at > 3 * b.everyMs)
    .map(([name, b]) => ({ name, secondsAgo: Math.round((now - b.at) / 1000) }));

export const resetBeats = (): void => beats.clear();
