import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import postgres from "postgres";
import { getDb } from "../src/db";
import * as q from "../src/db/queries";
import app, { refreshForward } from "../src/app";

const url = process.env.TEST_DATABASE_URL || "postgres://unused:unused@localhost:1/unused";
const suffix = crypto.randomUUID().slice(0, 8);
const sourceId = `CSOURCE${suffix}`.toUpperCase().replace(/-/g, "");
const newsId = `CNEWS${suffix}`.toUpperCase().replace(/-/g, "");
const otherId = `COTHER${suffix}`.toUpperCase().replace(/-/g, "");
const sourceTs = "1700000000.000001";
const newsTs = "1700000001.000001";

describe.skipIf(!process.env.TEST_DATABASE_URL)("refresh forward shortcut", () => {
  const raw = postgres(url, { max: 1 });
  const db = getDb(url);

  const channel = (id: string): q.Channel => ({
    id,
    name: id,
    teamId: "T1",
    enabled: true,
    linkMode: false,
    webhookUrl: "",
    autoApproveUsers: [],
    manualUsers: [],
    triggerMode: "message",
    approvedPosters: ["poster"],
    accessPermUsers: ["*"],
    trackReplies: false,
    metadataSchema: "",
    metadataRequired: false,
    properties: "",
    staticMetadata: "",
    createdAt: "",
  });

  function fakeSlack(live: any) {
    const updates: any[] = [];
    const posts: any[] = [];
    const slack = {
      conversations: {
        info: async () => ({ channel: { creator: "UCREATOR" } }),
        history: async () => ({ messages: live ? [live] : [] }),
      },
      users: { info: async ({ user }: any) => ({ user: { name: user, real_name: user, profile: {} } }) },
      chat: {
        getPermalink: async ({ channel, message_ts }: any) => ({
          permalink: `https://hackclub.slack.com/archives/${channel}/p${message_ts.replace(".", "")}`,
        }),
        update: async (args: any) => (updates.push(args), { ok: true }),
        postMessage: async (args: any) => (posts.push(args), { ok: true, ts: "9.9" }),
      },
    } as any;
    return { slack, updates, posts };
  }

  const run = (slack: any, extra: Partial<Parameters<typeof refreshForward>[2]> = {}) =>
    refreshForward(db, slack, {
      channelId: newsId,
      messageTs: newsTs,
      userId: "UPOSTER",
      lockdownUsers: [],
      ...extra,
    });

  const edited = { ts: sourceTs, user: "UPOSTER", text: "short edit" };

  async function clean() {
    await raw`delete from bot_actions where source_channel_id = ${sourceId}`;
    await raw`delete from subscriptions where source_channel_id = ${sourceId}`;
    await raw`delete from messages where channel_id = ${sourceId}`;
  }

  beforeAll(async () => {
    for (const id of [sourceId, newsId, otherId]) await q.upsertChannel(db, channel(id));
  });

  beforeEach(async () => {
    await clean();
    await q.upsertMessage(db, {
      slackTs: sourceTs,
      channelId: sourceId,
      userId: "UPOSTER",
      userName: "ada",
      text: "a much longer original announcement",
      timestamp: new Date(1700000000000).toISOString(),
      metadata: { topic: "ships" },
    });
    for (const id of [newsId, otherId]) {
      await raw`insert into subscriptions (subscriber_channel_id, source_channel_id) values (${id}, ${sourceId})`;
    }
    await q.addBotAction(db, {
      type: "pub",
      sourceChannelId: sourceId,
      sourceMessageTs: sourceTs,
      botChannelId: newsId,
      botMessageTs: newsTs,
      createdAt: "",
    });
  });

  afterAll(async () => {
    await clean();
    await raw`delete from channels where id in (${sourceId}, ${newsId}, ${otherId})`;
    await raw.end();
  });

  test("redraws only that forward, even when the edit is shorter", async () => {
    const { slack, updates, posts } = fakeSlack(edited);
    expect(await run(slack)).toContain("Refreshed");
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ channel: newsId, ts: newsTs });
    expect(updates[0].blocks[0].text.text).toBe("short edit");
    // otherId is subscribed but never got this message, and must not now
    expect(posts).toEqual([]);
    const stored = await q.getMessageBySlackTs(db, sourceId, sourceTs);
    expect(stored?.text).toBe("short edit");
    expect(JSON.stringify(stored?.metadata)).toContain("ships");
  });

  test("someone who can't approve the source message is refused", async () => {
    const { slack, updates } = fakeSlack(edited);
    expect(await run(slack, { userId: "USTRANGER" })).toContain("permission");
    expect(updates).toEqual([]);
    expect((await q.getMessageBySlackTs(db, sourceId, sourceTs))?.text).toContain("longer");
  });

  test("a message that is not a forward is refused", async () => {
    const { slack, updates } = fakeSlack(edited);
    expect(await run(slack, { messageTs: "1.1" })).toContain("isn't an indigest forward");
    expect(updates).toEqual([]);
  });

  test("a source Slack can't return leaves the forward and the feed alone", async () => {
    const { slack, updates } = fakeSlack(null);
    expect(await run(slack)).toContain("Couldn't fetch");
    expect(updates).toEqual([]);
    expect((await q.getMessageBySlackTs(db, sourceId, sourceTs))?.text).toContain("longer");
  });

  test("a failed Slack update is reported", async () => {
    const { slack } = fakeSlack(edited);
    slack.chat.update = async () => {
      throw new Error("cant_update_message");
    };
    expect(await run(slack)).toContain("couldn't be updated");
  });

  test("the callback_id is not treated as a backfill", async () => {
    const env = {
      DATABASE_URL: url,
      SLACK_SIGNING_SECRET: "test-signing-secret",
      SLACK_BOT_TOKEN: "xoxb-test",
    } as any;
    const body = `payload=${encodeURIComponent(
      JSON.stringify({
        type: "message_action",
        callback_id: "refresh_forward",
        channel: { id: newsId },
        message: { ts: "1.1" },
        user: { id: "UPOSTER" },
        response_url: "https://hooks.slack.test/reply",
      }),
    )}`;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(env.SLACK_SIGNING_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`v0:${timestamp}:${body}`));
    const hex = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const pending: Promise<unknown>[] = [];
    const calls: { url: string; body: string }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: any, init: any) => {
      calls.push({ url: String(input), body: String(init?.body) });
      return new Response("{}");
    }) as any;
    try {
      const res = await app.request(
        "/interactions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Slack-Request-Timestamp": timestamp,
            "X-Slack-Signature": `v0=${hex}`,
          },
          body,
        },
        env,
        { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {} } as any,
      );
      expect(res.status).toBe(200);
      await Promise.all(pending);
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://hooks.slack.test/reply");
    expect(calls[0]!.body).toContain("isn't an indigest forward");
  });
});
