import { json, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { all, one, run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { parseOcrText } from "@/lib/ocr/parse";
import { rateLimit } from "@/lib/rate-limit";
import { ocrScanSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const GET = route(async () => {
  const user = await requireUser();
  const rows = await all<{
    id: number;
    filename: string;
    mime_type: string;
    size_bytes: number;
    status: string;
    confidence: number;
    raw_text: string;
    fields_json: string;
    field_confidence_json: string;
    engine: string;
    duration_ms: number;
    created_at: string;
  }>(
    `SELECT id, filename, mime_type, size_bytes, status, confidence, raw_text, fields_json, field_confidence_json, engine,
            duration_ms, created_at
       FROM ocr_scans WHERE user_id = ? ORDER BY id DESC LIMIT 20`,
    user.id
  );
  const stats = await one<{ total: number; avg: number | null; low: number }>(
    `SELECT COUNT(*) AS total, AVG(confidence) AS avg, SUM(CASE WHEN confidence < 60 THEN 1 ELSE 0 END) AS low
       FROM ocr_scans WHERE user_id = ?`,
    user.id
  );
  return json({
    scans: rows.map((row) => ({
      ...row,
      fields: JSON.parse(row.fields_json) as Record<string, string>,
      fieldConfidence: JSON.parse(row.field_confidence_json) as Record<string, number>,
    })),
    stats: { total: Number(stats?.total ?? 0), averageConfidence: Math.round(Number(stats?.avg ?? 0)), lowConfidence: Number(stats?.low ?? 0) },
  });
});

export const POST = route(async (request) => {
  const user = await requireUser();
  const limit = rateLimit(`ocr:${user.id}`, 20, 60_000);
  if (!limit.allowed) throw new ApiError(429, "Too many scans. Wait a moment and retry.", "rate_limited");

  const body = await parseBody(request, ocrScanSchema);

  // Server re-parses the recognised text; client-supplied field values are not trusted.
  const parsed = parseOcrText(body.rawText, body.confidence);
  const fieldCount = Object.keys(parsed.fields).length;
  const status = fieldCount > 0 ? "processed" : "failed";

  const inserted = (await run(
    `INSERT INTO ocr_scans
      (user_id, filename, mime_type, size_bytes, status, confidence, raw_text, fields_json, field_confidence_json, engine, duration_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'tesseract.js (on-device)', ?)`,
    user.id,
    body.filename,
    body.mimeType,
    body.sizeBytes,
    status,
    Math.round(body.confidence),
    body.rawText.slice(0, 20000),
    JSON.stringify(parsed.fields),
    JSON.stringify(parsed.confidence),
    body.durationMs
  )).lastInsertRowid;

  return json(
    {
      scan: {
        id: inserted,
        status,
        fields: parsed.fields,
        confidence: parsed.confidence,
        overallConfidence: Math.round(body.confidence),
        warnings: parsed.warnings,
      },
    },
    201
  );
});
