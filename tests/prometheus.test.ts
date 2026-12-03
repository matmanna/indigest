import { describe, expect, test } from "bun:test";
import {
  parseCommentRemovalConfig,
  removalReason,
  removeMessages,
  type CommentRemovalConfig,
} from "../src/lib/prometheus";

const config: CommentRemovalConfig = {
  apiKey: "pk_test",
  apiUrl: "https://prometheus.example",
  channel: "C123",
  keyIds: new Set([7]),
};

describe("parseCommentRemovalConfig", () => {
  test("is off unless the key, channel and allowed API keys are all set", () => {
    expect(parseCommentRemovalConfig({})).toBeUndefined();
    expect(
      parseCommentRemovalConfig({ PROMETHEUS_API_KEY: "k", PROMETHEUS_CHANNEL: "C1" }),
    ).toBeUndefined();
    expect(
      parseCommentRemovalConfig({
        PROMETHEUS_API_KEY: "k",
        COMMENT_REMOVAL_KEY_IDS: "3",
      }),
    ).toBeUndefined();
  });

  test("reads the allowed API key IDs and defaults the URL", () => {
    const parsed = parseCommentRemovalConfig({
      PROMETHEUS_API_KEY: " k ",
      PROMETHEUS_CHANNEL: "C1",
      COMMENT_REMOVAL_KEY_IDS: "3, 12,nope,",
    });
    expect(parsed?.apiKey).toBe("k");
    expect(parsed?.apiUrl).toBe("https://prometheus.hackclub.com");
    expect([...parsed!.keyIds]).toEqual([3, 12]);
  });
});

describe("removeMessages", () => {
  test("sends batches of 50 with the key and reason", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), init });
      const { ts } = JSON.parse(String(init.body)) as { ts: string[] };
      return Response.json({ ok: true, deleted: ts, failed: [] });
    }) as unknown as typeof fetch;
    const timestamps = Array.from({ length: 51 }, (_, i) => `1700000000.${i}`);
    const result = await removeMessages(config, timestamps, "over", fetcher);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe("https://prometheus.example/api/v1/messages/delete");
    expect(new Headers(calls[0]!.init.headers).get("Authorization")).toBe("Bearer pk_test");
    expect(JSON.parse(String(calls[0]!.init.body)).reason).toBe("over");
    expect(result.deleted).toHaveLength(51);
  });

  test("reports failures instead of throwing", async () => {
    const fetcher = (async () => new Response("no", { status: 403 })) as unknown as typeof fetch;
    const result = await removeMessages(config, ["1.1"], "over", fetcher);
    expect(result.failed).toEqual([{ ts: "1.1", error: "http_403" }]);

    const down = (async () => {
      throw new Error("down");
    }) as unknown as typeof fetch;
    expect((await removeMessages(config, ["1.2"], "over", down)).failed).toEqual([
      { ts: "1.2", error: "unreachable" },
    ]);
  });
});

test("removalReason names both limits", () => {
  expect(removalReason({ perDay: 2, total: 10000 })).toContain("2 a day");
});
