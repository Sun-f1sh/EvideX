import type { Metadata } from "next";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { all, one } from "@/lib/db";
import { can } from "@/lib/permissions";
import {
  CLASSIFICATIONS,
  CLASSIFICATION_META,
  EVIDENCE_LEVEL_META,
  formatDateTime,
  type Classification,
  type EvidenceLevelLabel,
} from "@/lib/format";
import { Badge, Button, Card, EmptyState, Input, LinkButton, Select } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";

export const metadata: Metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

type Params = Promise<Record<string, string | string[] | undefined>>;

function value(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const entry = params[key];
  return Array.isArray(entry) ? entry[0] : entry;
}

export default async function ReportsPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const user = await getSessionUser();
  const canReadAll = user ? can(user.roleKey, "reports.read_all") : false;
  const q = value(params, "q");
  const classification = value(params, "classification");
  const page = Math.max(1, Number(value(params, "page") ?? 1));
  const pageSize = 20;

  const clauses: string[] = [];
  const bindings: Array<string | number> = [];
  if (!canReadAll) {
    clauses.push("v.user_id = ?");
    bindings.push(user?.id ?? 0);
  }
  if (q?.trim()) {
    clauses.push("(r.report_number LIKE ? OR v.public_id LIKE ? OR v.matched_name LIKE ?)");
    bindings.push(`%${q.trim()}%`, `%${q.trim()}%`, `%${q.trim()}%`);
  }
  if (classification) {
    clauses.push("v.classification = ?");
    bindings.push(classification);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const rows = await all<{
    id: number;
    report_number: string;
    request_id: number;
    public_id: string;
    classification: Classification;
    evidence_level: string | null;
    matched_name: string | null;
    generated_at: string;
    user_name: string | null;
  }>(
    `SELECT r.id, r.report_number, r.request_id, v.public_id, v.classification, v.evidence_level,
            CASE WHEN EXISTS (SELECT 1 FROM verification_annotations a WHERE a.request_id = v.id AND a.reverted_at IS NULL)
                 THEN NULL ELSE v.matched_name END AS matched_name,
            r.generated_at, u.name AS user_name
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Evidence reports</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Exportable verification reports</h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            Every verification generates a numbered report with field comparisons, sources searched, evidence level and limitations. PDFs are
            rendered server-side from stored data.
          </p>
        </div>
        <LinkButton href="/app/verify" variant="gold" size="sm" icon="verify">
          New verification
        </LinkButton>
      </div>

      <Card className="p-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="label" htmlFor="r-q">Search</label>
            <Input id="r-q" name="q" defaultValue={q} placeholder="Report number, request ID or medicine" />
          </div>
          <div>
            <label className="label" htmlFor="r-class">Classification</label>
            <Select id="r-class" name="classification" defaultValue={classification ?? ""}>
              <option value="">All outcomes</option>
              {CLASSIFICATIONS.map((key) => (
                <option key={key} value={key}>{CLASSIFICATION_META[key].label}</option>
              ))}
            </Select>
          </div>
          <Button type="submit" variant="ink" size="sm">Filter</Button>
          <Link href="/app/reports" className="pb-2.5 text-[11px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink">
            Reset
          </Link>
        </form>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon="reports"
            title="No reports yet"
            description="A report is created automatically with every verification. Run one to generate your first export."
            action={<LinkButton href="/app/verify" size="sm" variant="gold">Verify a medicine</LinkButton>}
          />
        </Card>
      ) : (
        <div className="table-wrap">
          <table className="data-table min-w-[820px]">
            <thead>
              <tr>
                <th>Report</th>
                <th>Medicine</th>
                <th>Classification</th>
                <th>Evidence</th>
                <th>Generated</th>
                <th className="text-right">Export</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const meta = CLASSIFICATION_META[row.classification];
                return (
                  <tr key={row.id}>
                    <td>
                      <Link href={`/app/reports/${row.id}`} className="font-mono text-[11px] text-ink hover:underline">
                        {row.report_number}
                      </Link>
                      <p className="font-mono text-[9.5px] text-warm-grey">{row.public_id}</p>
                    </td>
                    <td className="text-[12px] text-ink">
                      {row.matched_name ?? "No reliable match"}
                      {canReadAll && row.user_name ? <p className="text-[10px] text-warm-grey">{row.user_name}</p> : null}
                    </td>
                    <td><Badge tone={meta.tone}>{meta.short}</Badge></td>
                    <td>
                      <Badge tone={EVIDENCE_LEVEL_META[(row.evidence_level ?? "legacy") as EvidenceLevelLabel]?.tone ?? "muted"}>
                        {EVIDENCE_LEVEL_META[(row.evidence_level ?? "legacy") as EvidenceLevelLabel]?.short ?? "Legacy"}
                      </Badge>
                    </td>
                    <td className="tnum whitespace-nowrap text-[10.5px] text-warm-grey">{formatDateTime(row.generated_at)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <a href={`/api/reports/${row.id}/pdf`} className="btn btn-outline btn-sm" aria-label={`Download ${row.report_number} PDF`}>
                          <Icon name="download" size={13} /> PDF
                        </a>
                        <a href={`/api/reports/${row.id}/csv`} className="btn btn-ghost btn-sm" aria-label={`Download ${row.report_number} CSV`}>
                          CSV
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pagination page={page} pageSize={pageSize} total={Number(total?.count ?? 0)} basePath="/app/reports" params={{ q, classification }} />
        </div>
      )}
    </div>
  );
}
