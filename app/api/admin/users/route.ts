import { json, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { all, one } from "@/lib/db";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  await requirePermission("users.read");
  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Number(params.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(params.get("pageSize") ?? 20)));
  const clauses: string[] = [];
  const bindings: Array<string | number> = [];

  if (params.get("q")?.trim()) {
    clauses.push("(u.name LIKE ? OR u.email LIKE ? OR u.organisation LIKE ?)");
    const term = `%${params.get("q")?.trim()}%`;
    bindings.push(term, term, term);
  }
  if (params.get("role") && params.get("role") !== "all") {
    clauses.push("r.key = ?");
    bindings.push(params.get("role") as string);
  }
  if (params.get("status") && params.get("status") !== "all") {
    clauses.push("u.status = ?");
    bindings.push(params.get("status") as string);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const rows = await all<{
    id: number;
    name: string;
    email: string;
    organisation: string | null;
    status: string;
    role_key: string;
    email_verified_at: string | null;
    created_at: string;
    last_login_at: string | null;
    verification_count: number;
    last_verification_at: string | null;
  }>(
    `SELECT u.id, u.name, u.email, u.organisation, u.status, r.key AS role_key, u.email_verified_at, u.created_at, u.last_login_at,
            (SELECT COUNT(*) FROM verification_requests v WHERE v.user_id = u.id) AS verification_count,
            (SELECT MAX(v.created_at) FROM verification_requests v WHERE v.user_id = u.id) AS last_verification_at
       FROM users u JOIN roles r ON r.id = u.role_id
       ${where} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
    ...bindings,
    pageSize,
    (page - 1) * pageSize
  );
  const total = await one<{ count: number }>(
    `SELECT COUNT(*) AS count FROM users u JOIN roles r ON r.id = u.role_id ${where}`,
    ...bindings
  );

  return json({ rows, total: Number(total?.count ?? 0), page, pageSize });
});
