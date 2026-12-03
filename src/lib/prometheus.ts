// Removing comments over a limit from Slack, through Prometheus
// (https://github.com/hackclub/prometheus). A Prometheus key belongs to one
// channel manager and works in one channel; the deletion is logged and the
// poster told why, as if that manager had deleted it.

export interface CommentRemovalConfig {
  apiKey: string;
  apiUrl: string;
  /** The one channel the Prometheus key works in. */
  channel: string;
  /** Indigest API keys allowed to ask for removal. */
  keyIds: Set<number>;
}

/** Removal is on only when the key, its channel and an allowed API key are all set. */
export function parseCommentRemovalConfig(env: {
  PROMETHEUS_API_KEY?: string;
  PROMETHEUS_API_URL?: string;
  PROMETHEUS_CHANNEL?: string;
  COMMENT_REMOVAL_KEY_IDS?: string;
}): CommentRemovalConfig | undefined {
  const apiKey = env.PROMETHEUS_API_KEY?.trim();
  const channel = env.PROMETHEUS_CHANNEL?.trim();
  const keyIds = new Set(
    (env.COMMENT_REMOVAL_KEY_IDS ?? "")
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0),
  );
  if (!apiKey || !channel || keyIds.size === 0) return undefined;
  return {
    apiKey,
    apiUrl: env.PROMETHEUS_API_URL?.trim() || "https://prometheus.hackclub.com",
    channel,
    keyIds,
  };
}

// Prometheus takes up to 50 timestamps per request.
const BATCH = 50;

/**
 * Delete messages through Prometheus. Failures are logged, not thrown: the
 * site already hides these comments, so a failed removal only leaves them in
 * Slack until the next request asks again.
 */
export async function removeMessages(
  config: CommentRemovalConfig,
  timestamps: string[],
  reason: string,
  fetcher: typeof fetch = fetch,
): Promise<{ deleted: string[]; failed: { ts: string; error: string }[] }> {
  const deleted: string[] = [];
  const failed: { ts: string; error: string }[] = [];
  for (let i = 0; i < timestamps.length; i += BATCH) {
    const ts = timestamps.slice(i, i + BATCH);
    try {
      const response = await fetcher(new URL("/api/v1/messages/delete", config.apiUrl), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ts, reason: reason.slice(0, 500) }),
      });
      if (!response.ok) {
        console.error(`Prometheus returned ${response.status} removing ${ts.length} comments`);
        failed.push(...ts.map((t) => ({ ts: t, error: `http_${response.status}` })));
        continue;
      }
      const body = (await response.json()) as {
        deleted?: string[];
        failed?: { ts: string; error: string }[];
      };
      deleted.push(...(body.deleted ?? []));
      failed.push(...(body.failed ?? []));
    } catch (error) {
      console.error("Unable to reach Prometheus to remove comments", error);
      failed.push(...ts.map((t) => ({ ts: t, error: "unreachable" })));
    }
  }
  if (failed.length > 0) {
    console.error(`Prometheus could not remove ${failed.length} comments`, failed);
  }
  return { deleted, failed };
}

/** What the poster is told when a comment is removed. */
export function removalReason(limits: { perDay: number; total: number }): string {
  return `Over the Slacker News comment limit of ${limits.perDay} a day and ${limits.total} in all. It was not shown on the site.`;
}
