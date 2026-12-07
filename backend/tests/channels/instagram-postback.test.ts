import { describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn(async () => ({ data: { username: "pessoa" } })), post: vi.fn() } }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/services/CommercialServices/Detect", () => ({}));
vi.mock("../../src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
const handle = vi.fn(async () => null);
vi.mock("../../src/services/InboundServices/HandleChannelMessage", () => ({ default: (...a: any[]) => handle(...a) }));

import { processMetaWebhook } from "../../src/channels/meta";

describe("toque em botão postback (Já sigo) chega como mensagem", () => {
  it("vira uma mensagem com o título do botão e o id do toque", async () => {
    const w = { id: 1, channel: "instagram", config: JSON.stringify({ accessToken: "tok", mode: "oauth" }) };
    await processMetaWebhook(w as any, { entry: [{ messaging: [{ sender: { id: "77" }, timestamp: 1700000000000, postback: { mid: "mid.pb1", title: "Já sigo", payload: "IG_FOLLOW_CHECK" } }] }] });
    expect(handle).toHaveBeenCalledTimes(1);
    expect(handle.mock.calls[0][0]).toMatchObject({ contactNumber: "ig_77", messageId: "mid.pb1", body: "Já sigo" });
  });
});
