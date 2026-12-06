import { NextResponse } from "next/server";
import type { ZodType, ZodTypeDef, z } from "zod";
import { getSessionUser, requirePermission, type SessionUser } from "./auth";
import { getConfig } from "./db";
import { ApiError, isApiError } from "./errors";
import type { Permission } from "./permissions";

export function json(data: unknown, status = 200, headers?: Record<string, string>): NextResponse {
  return NextResponse.json({ ok: true, data }, { status, headers });
}

export function fail(status: number, message: string, code = "request_failed", details?: unknown): NextResponse {
  return NextResponse.json({ ok: false, error: { message, code, details } }, { status });
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "127.0.0.1";
}

/**
 * Same-origin enforcement for state-changing requests. Browser fetch sends Origin
 * on every non-GET request; requests without an Origin (CLI, server-to-server)
 * cannot carry the SameSite=Lax session cookie cross-site.
 */
export function assertSameOrigin(request: Request): void {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("host");
  const configured = process.env.APP_URL ? new URL(process.env.APP_URL).origin : null;
  const candidates = new Set<string>();
  if (configured) candidates.add(configured);
  if (host) {
    candidates.add(`http://${host}`);
    candidates.add(`https://${host}`);
  }
  if (!candidates.has(origin)) {
    throw new ApiError(403, "Cross-origin request rejected.", "origin_rejected");
  }
}

export async function assertNotMaintenance(user: SessionUser | null, method: string): Promise<void> {
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return;
  const settings = await getConfig<{ maintenanceMode: boolean; maintenanceMessage: string }>("system.settings", {
    maintenanceMode: false,
    maintenanceMessage: "",
  });
  if (settings.maintenanceMode && user?.roleKey !== "super_admin") {
    throw new ApiError(503, settings.maintenanceMessage || "EvideX is in maintenance mode.", "maintenance");
  }
}

type Handler<C> = (request: Request, context: C) => Promise<Response> | Response;

/** Wraps a route handler with error mapping, origin checks and maintenance gating. */
export function route<C>(handler: Handler<C>) {
  return async (request: Request, context: C): Promise<Response> => {
    try {
      assertSameOrigin(request);
      const user = await getSessionUser();
      await assertNotMaintenance(user, request.method);
      return await handler(request, context);
    } catch (error) {
      if (isApiError(error)) {
        return fail(error.status, error.message, error.code, error.details);
      }
      // Email configuration and delivery failures are operational, not internal
      // faults. Report them explicitly so a deployment never appears to have
      // sent a message it did not send.
      const mailCode = (error as { code?: unknown }).code;
      if (mailCode === "database_not_configured") {
        console.error("[evidex] database is not configured");
        return fail(503, (error as Error).message, "database_not_configured");
      }
      if (mailCode === "mail_not_configured") {
        console.error("[evidex] email delivery is not configured");
        return fail(503, (error as Error).message, "mail_not_configured");
      }
      if (mailCode === "mail_delivery_failed") {
        console.error("[evidex] email delivery failed");
        return fail(502, (error as Error).message, "mail_delivery_failed");
      }
      console.error("[evidex] unhandled API error", error);
      return fail(500, "Something went wrong on our side. The action was not completed.", "internal_error");
    }
  };
}

export async function parseBody<S extends ZodType<unknown, ZodTypeDef, unknown>>(
  request: Request,
  schema: S
): Promise<z.output<S>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON.", "invalid_json");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    throw new ApiError(422, details[0]?.message ?? "Please check the submitted values.", "validation_failed", details);
  }
  return parsed.data;
}

export async function requireUserApi(): Promise<SessionUser> {
  const { requireUser } = await import("./auth");
  return requireUser();
}

export { requirePermission };
