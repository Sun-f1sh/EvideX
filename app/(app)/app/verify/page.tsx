import type { Metadata } from "next";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { VerifyWorkspace } from "@/components/app/VerifyWorkspace";
import { Badge } from "@/components/ui/primitives";
import { CLASSIFICATION_META, formatDateTime, type Classification } from "@/lib/format";

export const metadata: Metadata = { title: "Verify Medicine" };
export const dynamic = "force-dynamic";

type Params = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function VerifyPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const initial = { name: first(params.name), batchNumber: first(params.batch) };
  const user = await getSessionUser();
  const recent = await all<{
    id: number;
    public_id: string;
    classification: Classification;
    created_at: string;
    matched_name: string | null;
    input_json: string;
  }>(
    `SELECT id, public_id, classification, created_at,
            CASE WHEN EXISTS (SELECT 1 FROM verification_annotations a WHERE a.request_id = verification_requests.id AND a.reverted_at IS NULL)
                 THEN NULL ELSE matched_name END AS matched_name,
            input_json
       FROM verification_requests WHERE user_id = ? ORDER BY id DESC LIMIT 5`,
    user?.id ?? 0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Verification workspace</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Compare a medicine against the evidence</h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            Submit what is printed on the pack. The engine compares it against provenance-labelled reference records and active
            alerts, then writes a numbered evidence report.
          </p>
        </div>
        <Link href="/app/history" className="text-[11px] text-ink underline decoration-sand underline-offset-4 hover:decoration-gold">
          View verification history
        </Link>
      </div>

      <VerifyWorkspace initial={initial} />

      {recent.length ? (
        <div className="rounded border border-sand bg-paper">
          <p className="border-b border-sand px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">
            Your recent checks
          </p>
          <ul className="divide-y divide-sand/70">
            {recent.map((row) => {
              const input = JSON.parse(row.input_json) as Record<string, string | null>;
              const meta = CLASSIFICATION_META[row.classification];
              return (
                <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink">
                    {input.name || input.batchNumber || "Submission"}{" "}
                    <span className="text-warm-grey">
                      · {row.matched_name ? `matched ${row.matched_name}` : "no reliable match"}
                    </span>
                  </span>
                  <Badge tone={meta.tone}>{meta.short}</Badge>
                  <span className="tnum text-[10px] text-warm-grey">{formatDateTime(row.created_at)}</span>
                  <Link href={`/app/history/${row.id}`} className="text-[10.5px] text-ink underline decoration-sand underline-offset-4">
                    Open
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
