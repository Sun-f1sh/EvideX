import type { Metadata } from "next";
import Link from "next/link";
import { all } from "@/lib/db";
import { searchMedicines } from "@/lib/medicines";
import { RECORD_TYPE_META, formatDate, number } from "@/lib/format";
import { Badge, Button, Card, EmptyState, Input, LinkButton, Select } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";

export const metadata: Metadata = { title: "Medicine Database" };
export const dynamic = "force-dynamic";

type Params = Promise<Record<string, string | string[] | undefined>>;

function value(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const entry = params[key];
  return Array.isArray(entry) ? entry[0] : entry;
}

export default async function DatabasePage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const q = value(params, "q");
  const recordType = value(params, "recordType") ?? "all";
  const source = value(params, "source") ?? "all";
  const sort = value(params, "sort") ?? "name";
  const dir = value(params, "dir") ?? "asc";
  const page = Math.max(1, Number(value(params, "page") ?? 1));

  const result = await searchMedicines({ q, recordType, source, sort, dir, page, pageSize: 20 });
  const sources = await all<{ key: string; name: string }>("SELECT key, name FROM data_sources WHERE enabled = 1 ORDER BY name");
  const typeCounts = await all<{ record_type: string; count: number }>(
    "SELECT record_type, COUNT(*) AS count FROM medicines WHERE status = 'active' GROUP BY record_type"
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Medicine intelligence database</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Reference records and batches</h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            {number(result.total)} active record{result.total === 1 ? "" : "s"} matching this view. Every record declares its
            provenance; simulated entries are never presented as authenticated medicines.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/api/medicines/export" variant="outline" size="sm" icon="download">
            Export CSV
          </LinkButton>
          <LinkButton href="/app/verify" variant="gold" size="sm" icon="verify">
            Verify a medicine
          </LinkButton>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {typeCounts.map((row) => {
          const meta = RECORD_TYPE_META[row.record_type] ?? RECORD_TYPE_META.simulated;
          return (
            <span key={row.record_type} className="inline-flex items-center gap-1.5 rounded border border-sand bg-paper px-2.5 py-1 text-[11px] text-warm-grey">
              <span className={meta.tone === "positive" ? "h-1.5 w-1.5 rounded-full bg-olive" : meta.tone === "warning" ? "h-1.5 w-1.5 rounded-full bg-gold" : "h-1.5 w-1.5 rounded-full bg-warm-grey"} />
              {meta.label}
              <span className="tnum text-ink">{number(Number(row.count))}</span>
            </span>
          );
        })}
      </div>

      <Card className="p-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="label" htmlFor="db-q">Search</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-warm-grey">
                <Icon name="search" size={14} />
              </span>
              <Input id="db-q" name="q" defaultValue={q} placeholder="Name, brand, composition, manufacturer or batch" className="pl-8" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="db-type">Record type</label>
            <Select id="db-type" name="recordType" defaultValue={recordType}>
              <option value="all">All types</option>
              {Object.entries(RECORD_TYPE_META).map(([key, meta]) => (
                <option key={key} value={key}>{meta.label}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="db-source">Source</label>
            <Select id="db-source" name="source" defaultValue={source}>
              <option value="all">All sources</option>
              {sources.map((entry) => (
                <option key={entry.key} value={entry.key}>{entry.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="db-sort">Sort</label>
            <Select id="db-sort" name="sort" defaultValue={sort}>
              <option value="name">Name</option>
              <option value="updated">Last updated</option>
              <option value="completeness">Completeness</option>
              <option value="manufacturer">Manufacturer</option>
              <option value="batches">Batch count</option>
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="db-dir">Direction</label>
            <Select id="db-dir" name="dir" defaultValue={dir}>
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </Select>
          </div>
          <Button type="submit" variant="ink" size="sm">Apply filters</Button>
          <Link href="/app/database" className="pb-2.5 text-[11px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink">
            Reset
          </Link>
        </form>
      </Card>

      {result.rows.length === 0 ? (
        <Card>
          <EmptyState
            icon="database"
            title="No records match these filters"
            description="Try a broader search, or clear the record-type and source filters. Reference coverage is partial by design."
            action={<LinkButton href="/app/database" size="sm" variant="outline">Clear filters</LinkButton>}
          />
        </Card>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Medicine</th>
                <th>Manufacturer</th>
                <th>Batches</th>
                <th>Type</th>
                <th>Source</th>
                <th className="text-right">Completeness</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => {
                const meta = RECORD_TYPE_META[row.record_type] ?? RECORD_TYPE_META.simulated;
                return (
                  <tr key={row.id}>
                    <td>
                      <Link href={`/app/database/${row.id}`} className="font-medium text-ink hover:underline">
                        {row.name}
                      </Link>
                      <p className="text-[10.5px] text-warm-grey">
                        {row.strength ? `${row.strength} · ` : ""}
                        {row.dosage_form ?? "Form not recorded"}
                      </p>
                    </td>
                    <td className="text-[12px] text-ink-deep">{row.manufacturer_name ?? "Unattributed"}</td>
                    <td>
                      <span className="tnum rounded border border-sand bg-parchment-light px-1.5 py-0.5 text-[10.5px] text-ink-deep">
                        {row.batch_count}
                      </span>
                    </td>
                    <td><Badge tone={meta.tone}>{meta.label}</Badge></td>
                    <td className="max-w-[160px] truncate text-[11px] text-warm-grey" title={row.source_name ?? ""}>
                      {row.source_name ?? "—"}
                    </td>
                    <td className="text-right">
                      <div className="ml-auto flex w-24 items-center gap-2">
                        <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-parchment">
                          <div className="h-full rounded-full bg-gold" style={{ width: `${row.completeness}%` }} />
                        </div>
                        <span className="tnum text-[10px] text-warm-grey">{row.completeness}%</span>
                      </div>
                    </td>
                    <td className="tnum whitespace-nowrap text-[11px] text-warm-grey">{formatDate(row.updated_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pagination
            page={page}
            pageSize={result.pageSize}
            total={result.total}
            basePath="/app/database"
            params={{ q, recordType: recordType === "all" ? undefined : recordType, source: source === "all" ? undefined : source, sort, dir }}
          />
        </div>
      )}

      <p className="text-[10.5px] leading-relaxed text-warm-grey">
        Records are reference evidence, not authentication. A record match confirms that details are consistent with a stored
        source; it does not confirm that a physical pack is genuine.
      </p>
    </div>
  );
}
