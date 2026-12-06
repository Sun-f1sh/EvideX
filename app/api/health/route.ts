import { NextResponse } from "next/server";
import { databaseHealthCheck } from "@/lib/db";
import { mailStatus } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  const database = await databaseHealthCheck();
  const mail = mailStatus();
  const ok = database.ok;

  return NextResponse.json(
    {
      status: ok ? "ok" : "degraded",
      service: "evidex",
      time: new Date().toISOString(),
      checks: {
        database: database.ok ? "up" : "down",
        integrity: database.ok ? "ok" : "unknown",
        latencyMs: database.latencyMs,
        driver: database.driver,
        pooled: database.pooled,
        schema: {
          expectedTables: database.expectedTables,
          missingTables: database.missingTables,
          missingViews: database.missingViews,
          migrations: database.migrations,
          serverVersion: database.serverVersion,
        },
        mail: { mode: mail.mode, configured: mail.configured },
      },
      ...(database.errorCode ? { error: { code: database.errorCode } } : {}),
      totalMs: Date.now() - started,
      version: "1.0.0",
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
