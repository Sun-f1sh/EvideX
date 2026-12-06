import { json, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { all, one } from "@/lib/db";
import { can } from "@/lib/permissions";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  const user = await requireUser();
  const params = new URL(request.url).searchParams;
  const canReadAll = can(user.roleKey, "reports.read_all");
  const page = Math.max(1, Number(params.get("page") ?? 1));
  const pageSize = 20;
  const search = params.get("q")?.trim();
  const clauses: string[] = [];
  const bindings: Array<string | number> = [];
  if (!canReadAll) {
    clauses.push("v.user_id = ?");
    bindings.push(user.id);
  }
  if (search) {
    clauses.push("(r.report_number LIKE ? OR v.public_id LIKE ? OR v.matched_name LIKE ?)");
    bindings.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (params.get("classification")) {
    clauses.push("v.classification = ?");
    bindings.push(params.get("classification") as string);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const rows = await all<{
    id: number;
    report_number: string;
    title: string;
    generated_at: string;
    request_id: number;
    public_id: string;
    classification: string;
    confidence: number;
    matched_name: string | null;
    user_name: string | null;
  }>(
    `SELECT r.id, r.report_number, r.title, r.generated_at, r.request_id, v.public_id, v.classification, v.confidence,
            v.matched_name, u.name AS user_name
       FROM reports r JOIN verification_requests v ON v.id = r.request_id LEFT JOIN users u ON u.id = r.user_id
       ${where} ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    ...bindings,
    pageSize,
    (page - 1) * pageSize
  );
  const total = await one<{ count: number }>(
    `SELECT COUNT(*) AS count FROM reports r JOIN verification_requests v ON v.id = r.request_id ${where}`,
    ...bindings
  );

  return json({ rows, total: Number(total?.count ?? 0), page, pageSize });
});
