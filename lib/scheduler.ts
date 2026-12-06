import { runSync, syncableSources } from "./sources";

export interface ScheduledSourceResult {
  source: string;
  status: "succeeded" | "failed" | "partial" | "skipped";
  created: number;
  updated: number;
  error?: string;
}

export interface ScheduledSyncResult {
  status: "disabled" | "completed" | "partial";
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  sources: ScheduledSourceResult[];
}

/**
 * Runs one scheduled synchronisation pass. Vercel Cron calls this through
 * /api/cron/sync; there is deliberately no in-process timer, because a
 * serverless instance can be frozen or replaced at any time.
 *
 * The route holds a PostgreSQL advisory lock, and each source also refuses to
 * start while it already has a queued/running job. Stale jobs are recovered in
 * runSync so a terminated invocation cannot block the next schedule.
 */
export async function runScheduledSync(options?: { deadlineMs?: number }): Promise<ScheduledSyncResult> {
  const startedAt = new Date();
  const deadline = Date.now() + (options?.deadlineMs ?? 50_000);

  if (process.env.AUTO_SYNC === "0") {
    return {
      status: "disabled",
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      durationMs: 0,
      sources: [],
    };
  }

  const sources = await syncableSources();
  const results: ScheduledSourceResult[] = [];

  for (const source of sources) {
    if (Date.now() >= deadline) {
      results.push({ source: source.key, status: "skipped", created: 0, updated: 0, error: "Execution deadline reached." });
      continue;
    }
    try {
      const outcome = await runSync({ sourceKey: source.key, triggeredBy: "scheduler", mode: "incremental" });
      results.push({
        source: source.key,
        status: outcome.status,
        created: outcome.created,
        updated: outcome.updated,
        error: outcome.error ?? undefined,
      });
    } catch (error) {
      // A source-level failure must not stop the remaining jobs.
      results.push({
        source: source.key,
        status: "failed",
        created: 0,
        updated: 0,
        error: (error as Error).message,
      });
    }
  }

  const failed = results.some((result) => result.status === "failed" || result.status === "skipped");
  return {
    status: failed ? "partial" : "completed",
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    sources: results,
  };
}
