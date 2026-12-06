import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { withAdvisoryLock } from "@/lib/db";
import { runScheduledSync } from "@/lib/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Vercel Cron entry point. Configure the schedule in vercel.json and set
 * CRON_SECRET in the Vercel project. A PostgreSQL advisory lock prevents two
 * invocations from synchronising the same source concurrently.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET?.trim()) {
    return NextResponse.json(
      { ok: false, error: { code: "cron_not_configured", message: "CRON_SECRET is not configured." } },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (!authorised(request)) {
    return NextResponse.json(
      { ok: false, error: { code: "unauthorised", message: "Invalid cron credentials." } },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const execution = await withAdvisoryLock("evidex:scheduled-sync", () => runScheduledSync({ deadlineMs: 50_000 }));
    if (!execution.locked) {
      return NextResponse.json(
        { ok: false, error: { code: "sync_already_running", message: "A scheduled synchronisation is already running." } },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { ok: true, data: execution.result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[evidex] cron synchronisation failed", (error as Error).message);
    return NextResponse.json(
      { ok: false, error: { code: "sync_failed", message: "Scheduled synchronisation failed." } },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
