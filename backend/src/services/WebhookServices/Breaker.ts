// The circuit breaker of a webhook: a receiver that keeps failing is paused for a while instead of being called again and again. Every
// BREAKER_FAILURES failures in a row pause the webhook for BREAKER_PAUSE_MS; the deliveries wait (they are not lost and do not spend
// their attempts) and the webhook comes back alone. One delivery that works clears the count. The administration is told when it pauses.
export const BREAKER_FAILURES = 20;
export const BREAKER_PAUSE_MS = 3600000;

export interface BreakerState { failStreak: number; pausedUntil: Date | null }

export const isPaused = (state: BreakerState, now = new Date()): boolean => !!state.pausedUntil && new Date(state.pausedUntil).getTime() > now.getTime();

// the state after one delivery attempt; justPaused says the webhook has just been paused (time to tell the administration)
export const afterAttempt = (state: BreakerState, ok: boolean, now = new Date()): BreakerState & { justPaused: boolean } => {
  if (ok) return { failStreak: 0, pausedUntil: null, justPaused: false };
  const failStreak = (Number(state.failStreak) || 0) + 1;
  if (failStreak % BREAKER_FAILURES === 0) return { failStreak, pausedUntil: new Date(now.getTime() + BREAKER_PAUSE_MS), justPaused: true };
  return { failStreak, pausedUntil: state.pausedUntil || null, justPaused: false };
};
