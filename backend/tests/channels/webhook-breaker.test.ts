import { describe, expect, it } from "vitest";

import { afterAttempt, isPaused, BREAKER_FAILURES, BREAKER_PAUSE_MS } from "../../src/services/WebhookServices/Breaker";
import { diffLead } from "../../src/services/CrmServices/ChangeLog";

describe("the circuit breaker of a webhook", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  it("counts the failures in a row and pauses for an hour at the 20th", () => {
    let s = { failStreak: 0, pausedUntil: null as Date | null };
    for (let i = 1; i < BREAKER_FAILURES; i += 1) {
      const next = afterAttempt(s, false, now);
      expect(next.justPaused).toBe(false);
      s = next;
    }
    const paused = afterAttempt(s, false, now);
    expect(paused.failStreak).toBe(BREAKER_FAILURES);
    expect(paused.justPaused).toBe(true);
    expect(paused.pausedUntil!.getTime()).toBe(now.getTime() + BREAKER_PAUSE_MS);
    expect(isPaused(paused, now)).toBe(true);
    expect(isPaused(paused, new Date(now.getTime() + BREAKER_PAUSE_MS + 1))).toBe(false);
  });
  it("one delivery that works clears the count and the pause", () => {
    expect(afterAttempt({ failStreak: 19, pausedUntil: null }, true, now)).toEqual({ failStreak: 0, pausedUntil: null, justPaused: false });
  });
  it("after a pause, 20 more failures pause again", () => {
    expect(afterAttempt({ failStreak: 39, pausedUntil: null }, false, now).justPaused).toBe(true);
    expect(afterAttempt({ failStreak: 25, pausedUntil: null }, false, now).justPaused).toBe(false);
  });
});

describe("the record of what changed in a lead", () => {
  it("keeps only the tracked fields that changed and the custom fields by code", () => {
    const before = { ownerId: 1, courseId: 5, source: "WhatsApp", notes: "x", customFields: { turno: "noite", ingresso: "enem" } };
    const patch = { ownerId: 2, courseId: 5, source: "", notes: "y", customFields: { turno: "manhã", ingresso: "enem", nova: "sim" } };
    expect(diffLead(before, patch)).toEqual({
      ownerId: { from: 1, to: 2 },
      source: { from: "WhatsApp", to: null },
      "customFields.turno": { from: "noite", to: "manhã" },
      "customFields.nova": { from: null, to: "sim" }
    });
  });
});
