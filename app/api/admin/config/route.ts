import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { all, getConfig, setConfig } from "@/lib/db";
import { configSchema } from "@/lib/validation";

export const runtime = "nodejs";

async function readAll() {
  const rows = await all<{ key: string; value_json: string; updated_at: string }>(
    "SELECT key, value_json, updated_at FROM app_config ORDER BY key"
  );
  const config: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      config[row.key] = JSON.parse(row.value_json);
    } catch {
      config[row.key] = null;
    }
  }
  return { config, updatedAt: rows.map((row) => ({ key: row.key, updatedAt: row.updated_at })) };
}

export const GET = route(async () => {
  await requirePermission("config.read");
  const data = await readAll();
  return json({
    ...data,
    environment: {
      registrationEnabled: (process.env.REGISTRATION_ENABLED ?? "1") !== "0",
      autoSync: (process.env.AUTO_SYNC ?? "1") !== "0",
      syncIntervalHours: Number(process.env.SYNC_INTERVAL_HOURS ?? 6),
      mailMode: process.env.MAIL_MODE === "smtp" ? "smtp" : "console",
      openFdaKeyConfigured: Boolean(process.env.OPENFDA_API_KEY),
      nodeEnv: process.env.NODE_ENV ?? "development",
    },
  });
});

export const PATCH = route(async (request) => {
  const user = await requirePermission("config.manage");
  const body = await parseBody(request, configSchema);
  const changed: string[] = [];
  const before: Record<string, unknown> = {};

  for (const section of ["verification", "ocr", "retention", "export", "system", "sync"] as const) {
    const incoming = body[section];
    if (!incoming || Object.keys(incoming).length === 0) continue;
    const key =
      section === "verification"
        ? "verification.thresholds"
        : section === "ocr"
          ? "ocr.settings"
          : section === "retention"
            ? "retention.settings"
            : section === "export"
              ? "export.settings"
              : section === "system"
                ? "system.settings"
                : "sync.settings";
    const current = await getConfig<Record<string, unknown>>(key, {});
    before[key] = current;
    const merged = { ...current, ...incoming };
    await setConfig(key, merged, user.id);
    changed.push(key);
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: changed.includes("verification.thresholds") ? "config.verification_changed" : "config.updated",
    entityType: "app_config",
    entityId: changed.join(",") || null,
    metadata: { changed, before },
    ip: clientIp(request),
  });

  return json({ updated: changed, ...(await readAll()) });
});
