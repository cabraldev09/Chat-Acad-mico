import { describe, it, expect } from "vitest";
import { settleInflight } from "../../src/services/FlowServices/Inflight";

// a tap that arrives while the flow is still saving the block that asked must wait for it, not be dropped
describe("flow run being advanced", () => {
  it("waits until the run is saved", async () => {
    let busy = true;
    setTimeout(() => { busy = false; }, 250);
    const started = Date.now();
    expect(await settleInflight(1, 3000, () => busy)).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(200);
  });
  it("gives up after the limit when the run takes too long", async () => {
    expect(await settleInflight(1, 300, () => true)).toBe(false);
  });
  it("does not wait when nothing is being advanced", async () => {
    const started = Date.now();
    expect(await settleInflight(1, 3000, () => false)).toBe(true);
    expect(Date.now() - started).toBeLessThan(100);
  });
});
