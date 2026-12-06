import type { Metadata } from "next";
import Link from "next/link";
import { all } from "@/lib/db";
import { queryAudit } from "@/lib/audit";
import { Badge, Button, Card, EmptyState, Input, Select } from "@/components/ui/primitives";
import { Pagination } from "@/components/ui/Pagination";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

type Params = Promise<Record<string, string | string[] | undefined>>;

function value(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const entry = params[key];
  return Array.isArray(entry) ? entry[0] : entry;
}

export default async function AdminAuditPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const q = value(params, "q");
  const action = value(params, "action");
  const page = Math.max(1, Number(value(params, "page") ?? 1));
  const pageSize = 30;

  const { rows, total } = await queryAudit({ search: q, action, limit: pageSize, offset: (page - 1) * pageSize });
  const actions = await all<{ action: string; count: number }>(
    "SELECT action, COUNT(*) AS count FROM audit_logs GROUP BY action ORDER BY action"
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Accountability</p>
        <h1 className="mt-1.5 font-serif text-[26px] leading-tight text-ink">Audit log</h1>
        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
          Append-only record of authentication, administrative, data and configuration events. The application exposes no update or
          delete path for these entries.
        </p>
      </div>

      <Card className="p-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="label" htmlFor="a-q">Search</label>
            <Input id="a-q" name="q" defaultValue={q} placeholder="Action, actor email, entity or ID" />
          </div>
          <div>
            <label className="label" htmlFor="a-action">Action</label>
            <Select id="a-action" name="action" defaultValue={action ?? ""}>
              <option value="">All actions</option>
              {actions.map((entry) => (
                <option key={entry.action} value={entry.action}>
                  {entry.action} ({entry.count})
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" size="sm" variant="ink">Filter</Button>
          <Link href="/admin/audit" className="pb-2.5 text-[11px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink">
            Reset
          </Link>
        </form>
      </Card>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon="file" title="No audit entries match" description="Adjust the filters. Entries are created automatically as the platform is used." />
        ) : (
          <>
            <div className="table-wrap border-0 rounded-none">
              <table className="data-table min-w-[900px]">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Metadata</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    let metadata: Record<string, unknown> | null = null;
                    try {
                      metadata = JSON.parse(row.metadata_json) as Record<string, unknown>;
                    } catch {
                      metadata = null;
                    }
                    const keys = metadata ? Object.keys(metadata) : [];
                    return (
                      <tr key={row.id} className="align-top">
                        <td className="tnum whitespace-nowrap text-[10.5px] text-warm-grey">{formatDateTime(row.created_at)}</td>
                        <td className="text-[11px] text-ink-deep">{row.actor_email ?? <span className="text-warm-grey">system</span>}</td>
                        <td>
                          <Badge tone={row.action.startsWith("user.") || row.action.includes("role") ? "gold" : row.action.includes("failed") ? "critical" : "muted"}>
                            {row.action}
                          </Badge>
                        </td>
                        <td className="text-[10.5px] text-warm-grey">
                          {row.entity_type}
                          {row.entity_id ? <span className="block font-mono text-[9.5px] text-ink">{row.entity_id}</span> : null}
                        </td>
                        <td className="max-w-[320px]">
                          {keys.length ? (
                            <details className="text-[10px]">
                              <summary className="cursor-pointer text-warm-grey underline decoration-sand underline-offset-4">
                                {keys.slice(0, 3).join(", ")}
                                {keys.length > 3 ? ` +${keys.length - 3}` : ""}
                              </summary>
                              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-parchment-light p-2 font-mono text-[9px] text-ink-deep">
                                {JSON.stringify(metadata, null, 2)}
                              </pre>
                            </details>
                          ) : (
                            <span className="text-[10px] text-warm-grey">—</span>
                          )}
                        </td>
                        <td className="font-mono text-[9.5px] text-warm-grey">{row.ip ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={pageSize} total={total} basePath="/admin/audit" params={{ q, action }} />
          </>
        )}
      </Card>
    </div>
  );
}
