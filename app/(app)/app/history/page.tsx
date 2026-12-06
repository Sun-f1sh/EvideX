import type { Metadata } from "next";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { can } from "@/lib/permissions";
import { listVerificationHistory } from "@/lib/verification/service";
import { CLASSIFICATIONS, CLASSIFICATION_META, type EvidenceLevelLabel } from "@/lib/format";
import { Button, Card, Input, Select } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { HistoryTable, type HistoryRow } from "@/components/app/HistoryTable";

export const metadata: Metadata = { title: "Verification History" };
export const dynamic = "force-dynamic";

type Params = Promise<Record<string, string | string[] | undefined>>;

function value(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const entry = params[key];
  return Array.isArray(entry) ? entry[0] : entry;
}

export default async function HistoryPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const user = await getSessionUser();
  const canReadAll = user ? can(user.roleKey, "verification.read_all") : false;
  const q = value(params, "q");
  const classification = value(params, "classification");
  const from = value(params, "from");
  const to = value(params, "to");
  const medicine = value(params, "medicine");
  const page = Math.max(1, Number(value(params, "page") ?? 1));

  const result = await listVerificationHistory({
    search: q,
    classification,
    from,
    to,
    medicine,
    userId: canReadAll ? undefined : user?.id ?? 0,
    limit: 20,
    offset: (page - 1) * 20,
  });

  const medicines = await all<{ matched_name: string; count: number }>(
    `SELECT matched_name, COUNT(*) AS count FROM verification_requests v WHERE matched_name IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM verification_annotations a WHERE a.request_id = v.id AND a.reverted_at IS NULL)
      GROUP BY matched_name ORDER BY count DESC LIMIT 25`
  );

  const rows: HistoryRow[] = result.rows.map((row) => {
    const input = JSON.parse(row.input_json) as Record<string, string | null>;
    return {
      id: row.id,
      publicId: row.public_id,
      createdAt: row.created_at,
      classification: row.classification,
      evidenceLevel: (row.evidence_level ?? "legacy") as EvidenceLevelLabel,
      matchedName: row.matched_name,
      reportNumber: row.report_number,
      name: input.name ?? null,
      batch: input.batchNumber ?? null,
      owner: canReadAll ? row.user_name : null,
      canDelete: true,
    };
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Verification history</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Every check, retained</h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            {canReadAll
              ? "You can review verification records from every account. Individual records can only be removed by their owner or a super administrator."
              : "Records are stored in the backend and survive sign-out and restart. You can delete individual entries or clear your history."}
          </p>
        </div>
        <Link href="/app/verify" className="btn btn-gold btn-sm">
          <Icon name="verify" size={14} /> New verification
        </Link>
      </div>

      <Card className="p-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label className="label" htmlFor="h-q">Search</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-warm-grey">
                <Icon name="search" size={14} />
              </span>
              <Input id="h-q" name="q" defaultValue={q} placeholder="Request ID, medicine or summary" className="pl-8" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="h-class">Classification</label>
            <Select id="h-class" name="classification" defaultValue={classification ?? ""}>
              <option value="">All outcomes</option>
              {CLASSIFICATIONS.map((key) => (
                <option key={key} value={key}>{CLASSIFICATION_META[key].label}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="h-medicine">Matched medicine</label>
            <Select id="h-medicine" name="medicine" defaultValue={medicine ?? ""}>
              <option value="">Any</option>
              {medicines.map((entry) => (
                <option key={entry.matched_name} value={entry.matched_name}>{entry.matched_name} ({entry.count})</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="h-from">From</label>
            <Input id="h-from" name="from" type="date" defaultValue={from ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="h-to">To</label>
            <Input id="h-to" name="to" type="date" defaultValue={to ?? ""} />
          </div>
          <Button type="submit" variant="ink" size="sm">Filter</Button>
          <Link href="/app/history" className="pb-2.5 text-[11px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink">
            Reset
          </Link>
        </form>
      </Card>

      <Card className="overflow-hidden">
        <HistoryTable rows={rows} />
        <Pagination
          page={page}
          pageSize={result.total > 20 ? 20 : 20}
          total={result.total}
          basePath="/app/history"
          params={{ q, classification, from, to, medicine }}
        />
      </Card>
    </div>
  );
}
