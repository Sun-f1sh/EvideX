/**
 * Serverless deployments do not keep a Node process alive between requests, so
 * no in-process scheduler is started here. Synchronisation runs from the
 * secured Vercel Cron endpoint at /api/cron/sync (see vercel.json).
 *
 * Startup diagnostics validate configuration and, in production, verify that
 * the database is reachable and the schema is complete before serving traffic.
 * Failures are logged with non-secret codes; they are not swallowed into a
 * successful-looking state.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.EVIDEX_DEBUG_SCHEDULER === "1") {
      console.info("[evidex] in-process scheduler is disabled; use /api/cron/sync");
    }

    const { assertDatabaseConfigured, databaseHealthCheck } = await import("./lib/db");
    const { mailStatus } = await import("./lib/mail");

    try {
      const target = assertDatabaseConfigured();
      console.info(
        `[evidex][startup] database configured driver=${target.driver} pooled=${target.pooled} tls=${
          target.driver === "neon" || target.ssl ? "required" : "disabled"
        }`
      );
    } catch (error) {
      console.error(`[evidex][startup] database configuration error: ${(error as Error).message}`);
      return;
    }

    const mail = mailStatus();
    if (mail.configured) {
      console.info(`[evidex][startup] email delivery mode=${mail.mode} configured=true`);
    } else {
      console.error(`[evidex][startup] email delivery mode=${mail.mode} configured=false: ${mail.problems.join(" ")}`);
    }

    const runCheck =
      process.env.EVIDEX_STARTUP_DB_CHECK === "1" ||
      (process.env.NODE_ENV === "production" && process.env.EVIDEX_SKIP_STARTUP_DB_CHECK !== "1");
    if (!runCheck) return;

    const health = await databaseHealthCheck({ timeoutMs: 8_000 });
    if (health.ok) {
      console.info(
        `[evidex][startup] database check ok driver=${health.driver} latency=${health.latencyMs}ms tables=${health.expectedTables} migrations=${health.migrations}`
      );
    } else {
      console.error(
        `[evidex][startup] database check failed code=${health.errorCode ?? "schema_incomplete"} missingTables=${
          health.missingTables.length
        } missingViews=${health.missingViews.length}`
      );
    }
  }
}
