import { NextResponse } from "next/server";
import { one } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  let database = "down";
  let integrity = "unknown";
  try {
    const check = one<Record<string, string>>("PRAGMA integrity_check");
    integrity = check ? String(Object.values(check)[0]) : "unknown";
    database = "up";
  } catch {
    database = "down";
  }

  const status = database === "up" && integrity === "ok" ? "ok" : "degraded";
  return NextResponse.json(
    {
      status,
      service: "evidex",
      time: new Date().toISOString(),
      checks: { database, integrity, latencyMs: Date.now() - started },
      version: "1.0.0",
    },
    { status: status === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
