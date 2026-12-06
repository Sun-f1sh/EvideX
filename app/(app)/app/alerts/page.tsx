import type { Metadata } from "next";
import Link from "next/link";
import { searchAlerts } from "@/lib/alerts";
import { all } from "@/lib/db";
import { ALERT_TYPE_META, SEVERITY_META, VERIFICATION_LEVEL_META, formatDate, number } from "@/lib/format";
import { Badge, Button, Card, EmptyState, Input, LinkButton, Select } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";

export const metadata: Metadata = { title: "Regulatory Alerts" };
export const dynamic = "force-dynamic";

type Params = Promise<Record<string, string | string[] | undefined>>;

function value(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const entry = params[key];
  return Array.isArray(entry) ? entry[0] : entry;
}

export default async function AlertsPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const q = value(params, "q");
  const type = value(params, "type") ?? "all";
  const severity = value(params, "severity") ?? "all";
  const level = value(params, "level") ?? "all";
  const from = value(params, "from");
  const to = value(params, "to");
  const page = Math.max(1, Number(value(params, "page") ?? 1));

  const result = await searchAlerts({ q, type, severity, level, from, to, page, pageSize: 20 });
  const stats = await all<{ verification_level: string; count: number }>(
    "SELECT verification_level, COUNT(*) AS count FROM regulatory_alerts WHERE status = 'active' GROUP BY verification_level"
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Regulatory alert monitoring</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Alert intelligence</h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            Recalls, quality defects, counterfeit warnings and notices with an issuer, a publication date and a traceable
            source. Official-source records are separated from administrator-entered and simulated ones.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/app/sources" variant="outline" size="sm" icon="sources">
            Source status
          </LinkButton>
          <LinkButton href="/app/analytics" variant="ghost" size="sm" icon="analytics">
            Alert trends
          </LinkButton>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {stats.map((row) => {
          const meta = VERIFICATION_LEVEL_META[row.verification_level] ?? VERIFICATION_LEVEL_META.simulated;
          return (
            <span key={row.verification_level} className="inline-flex items-center gap-2 rounded border border-sand bg-paper px-2.5 py-1">
              <Badge tone={meta.tone}>{meta.label}</Badge>
              <span className="tnum text-[11px] text-ink">{number(Number(row.count))}</span>
            </span>
          );
        })}
        <span className="inline-flex items-center gap-2 rounded border border-sand bg-paper px-2.5 py-1 text-[11px] text-warm-grey">
          {number(result.total)} in this view
        </span>
      </div>

      <Card className="p-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label className="label" htmlFor="al-q">Search</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-warm-grey">
                <Icon name="search" size={14} />
              </span>
              <Input id="al-q" name="q" defaultValue={q} placeholder="Title, medicine, batch, manufacturer or authority" className="pl-8" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="al-type">Type</label>
            <Select id="al-type" name="type" defaultValue={type}>
              <option value="all">All types</option>
              {Object.entries(ALERT_TYPE_META).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="al-sev">Severity</label>
            <Select id="al-sev" name="severity" defaultValue={severity}>
              <option value="all">Any severity</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="al-level">Provenance</label>
            <Select id="al-level" name="level" defaultValue={level}>
              <option value="all">All records</option>
              <option value="official_source">Official source</option>
              <option value="admin_entered">Administrator entered</option>
              <option value="simulated">Simulated</option>
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="al-from">Published from</label>
            <Input id="al-from" name="from" type="date" defaultValue={from ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="al-to">to</label>
            <Input id="al-to" name="to" type="date" defaultValue={to ?? ""} />
          </div>
          <Button type="submit" variant="ink" size="sm">Apply</Button>
          <Link href="/app/alerts" className="pb-2.5 text-[11px] text-warm-grey underline decoration-sand underline-offset-4 hover:text-ink">
            Reset
          </Link>
        </form>
      </Card>

      {result.rows.length === 0 ? (
        <Card>
          <EmptyState
            icon="alerts"
            title="No alerts match these filters"
            description="Alert coverage depends on the sources connected to this deployment. An empty result is not a clean bill of health."
            action={<LinkButton href="/app/sources" size="sm" variant="outline">Check source status</LinkButton>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {result.rows.map((alert) => {
            const severityMeta = SEVERITY_META[alert.severity] ?? SEVERITY_META.low;
            const levelMeta = VERIFICATION_LEVEL_META[alert.verification_level] ?? VERIFICATION_LEVEL_META.simulated;
            return (
              <Card key={alert.id} className="p-4 transition-colors hover:border-gold/40">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={severityMeta.tone}>{severityMeta.label}</Badge>
                      <Badge tone={levelMeta.tone}>{levelMeta.label}</Badge>
                      <span className="text-[10.5px] text-warm-grey">{ALERT_TYPE_META[alert.alert_type] ?? alert.alert_type}</span>
                      {alert.status !== "active" ? <Badge tone="muted">{alert.status}</Badge> : null}
                    </div>
                    <Link href={`/app/alerts/${alert.id}`} className="mt-2 block font-serif text-[17px] leading-snug text-ink hover:underline">
                      {alert.title}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-warm-grey">{alert.summary}</p>
                  </div>
                  <div className="shrink-0 text-right text-[10.5px] text-warm-grey">
                    <p>{formatDate(alert.publication_date)}</p>
                    <p className="mt-0.5">{alert.authority}</p>
                    {alert.batch_number ? <p className="mt-1 font-mono text-[10px] text-ink-deep">batch {alert.batch_number}</p> : null}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-sand pt-2.5 text-[10.5px] text-warm-grey">
                  <span>Medicine: {alert.medicine_name}</span>
                  {alert.manufacturer_name ? <span>Manufacturer: {alert.manufacturer_name}</span> : null}
                  <span>Source: {alert.source_name ?? "—"}</span>
                  {alert.source_url ? (
                    <a href={alert.source_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-ink underline decoration-sand underline-offset-4">
                      Source URL <Icon name="external" size={10} />
                    </a>
                  ) : null}
                  <Link href={`/app/alerts/${alert.id}`} className="ml-auto text-ink underline decoration-sand underline-offset-4">
                    View alert
                  </Link>
                </div>
              </Card>
            );
          })}
          <div className="rounded border border-sand bg-paper">
            <Pagination
              page={page}
              pageSize={result.pageSize}
              total={result.total}
              basePath="/app/alerts"
              params={{
                q,
                type: type === "all" ? undefined : type,
                severity: severity === "all" ? undefined : severity,
                level: level === "all" ? undefined : level,
                from,
                to,
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
