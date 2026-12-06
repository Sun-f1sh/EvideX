import { syncableSources, runSync } from "./sources";

type SchedulerGlobal = { __evidexScheduler?: { timer: NodeJS.Timeout; initial: NodeJS.Timeout } };
const store = globalThis as unknown as SchedulerGlobal;

let running = false;

async function runDueSources() {
  if (running) return;
  running = true;
  try {
    for (const source of syncableSources()) {
      try {
        const outcome = await runSync({ sourceKey: source.key, triggeredBy: "scheduler", mode: "incremental" });
        console.info(`[evidex] scheduled sync ${source.key}: ${outcome.status} (created ${outcome.created})`);
      } catch (error) {
        // A source-level failure must not stop the remaining jobs.
        console.error(`[evidex] scheduled sync ${source.key} failed:`, (error as Error).message);
      }
    }
  } finally {
    running = false;
  }
}

/**
 * Scheduled ingestion for self-hosted deployments. In a serverless environment
 * this worker would move to an external scheduler; the dashboard always reports
 * the recorded last-sync time rather than assuming a live connection.
 */
export function startScheduler(): void {
  if (store.__evidexScheduler) return;
  if (process.env.AUTO_SYNC === "0") {
    console.info("[evidex] automatic synchronisation disabled (AUTO_SYNC=0)");
    return;
  }
  const hours = Math.max(1, Number(process.env.SYNC_INTERVAL_HOURS ?? 6));
  const intervalMs = hours * 3_600_000;
  const initial = setTimeout(() => {
    void runDueSources();
  }, 90_000);
  const timer = setInterval(() => {
    void runDueSources();
  }, intervalMs);
  initial.unref();
  timer.unref();
  store.__evidexScheduler = { timer, initial };
  console.info(`[evidex] synchronisation scheduler active every ${hours}h`);
}
