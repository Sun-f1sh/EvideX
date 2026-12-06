import type { Metadata } from "next";
import Link from "next/link";
import { analyticsSnapshot } from "@/lib/analytics";
import { CLASSIFICATION_META, RECORD_TYPE_META, formatDateTime, number, type Classification } from "@/lib/format";
import { Alert, Badge, Button, Card, CardHeader, Input, LinkButton } from "@/components/ui/primitives";
import { BarChart, DonutChart, HorizonBars, LineChart } from "@/components/ui/Charts";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = { title: "Intelligence Analytics" };
export const dynamic = "force-dynamic";

type Params = Promise<Record<string, string | string[] | undefined>>;

function value(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const entry = params[key];
  return Array.isArray(entry) ? entry[0] : entry;
}

const CLASS_COLORS: Record<string, string> = {
  official_alert: "#A52A32",
  potential_concern: "#B49353",
  no_alert_found: "#627B56",
  unverified_reference: "#24231F",
  insufficient_information: "#817D73",
};

export default async function AnalyticsPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const today = new Date();
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  const defaultTo = iso(today);
  const defaultFrom = iso(new Date(today.getTime() - 29 * 86_400_000));
  const from = value(params, "from") ?? defaultFrom;
  const to = value(params, "to") ?? defaultTo;

  const snapshot = await analyticsSnapshot(
    /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : defaultFrom,
    /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : defaultTo
  );
  const data = snapshot;

  const preset = (days: number) => {
    const end = new Date();
    const start = new Date(end.getTime() - (days - 1) * 86_400_000);
    return `/app/analytics?from=${iso(start)}&to=${iso(end)}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Intelligence analytics</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Evidence activity, described honestly</h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            {formatDateRange(data.range.from, data.range.to)} · {number(data.totals.verifications)} verification records in range.
            Figures describe stored platform activity, not the prevalence of counterfeit medicines.
          </p>
        </div>
        <LinkButton href={`/api/analytics/export?from=${data.range.from}&to=${data.range.to}`} variant="outline" size="sm" icon="download">
          Export CSV
        </LinkButton>
      </div>

      <Card className="p-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="an-from">From</label>
            <Input id="an-from" type="date" name="from" defaultValue={data.range.from} />
          </div>
          <div>
            <label className="label" htmlFor="an-to">To</label>
            <Input id="an-to" type="date" name="to" defaultValue={data.range.to} />
          </div>
          <Button type="submit" variant="ink" size="sm">Apply range</Button>
          <div className="ml-auto flex items-center gap-1 text-[10.5px]">
            <span className="text-warm-grey">Presets:</span>
            {[7, 30, 90].map((days) => (
              <Link key={days} href={preset(days)} className="rounded border border-sand px-2 py-1 text-ink-deep hover:bg-parchment">
                {days}d
              </Link>
            ))}
          </div>
        </form>
      </Card>

      {data.totals.verifications < 30 ? <Alert tone="warning" title="Small sample">{data.minSampleCaveat}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Verifications", value: data.totals.verifications, note: "in selected range" },
          { label: "Reference matches", value: data.totals.matches, note: "records matched" },
          { label: "Potential concerns", value: data.totals.concerns, note: "classification count" },
          { label: "Official alert outcomes", value: data.totals.officialAlerts, note: "checks with official alert" },
          { label: "OCR scans", value: data.totals.scans, note: "stored scan records" },
        ].map((item) => (
          <div key={item.label} className="card p-4">
            <p className="text-[10px] uppercase tracking-[0.12em] text-warm-grey">{item.label}</p>
            <p className="tnum mt-2 font-serif text-[26px] leading-none text-ink">{number(item.value)}</p>
            <p className="mt-1 text-[10px] text-warm-grey">{item.note}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader title="Verification volume" description="Daily records over the selected range" />
          <div className="p-4 sm:p-5">
            <LineChart
              points={data.volume.map((row) => ({ label: row.date, values: { total: row.total } }))}
              series={[{ key: "total", label: "Verifications", color: "#171714" }]}
              ariaLabel="Verification requests per day"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Outcome distribution" description="Classification of records in range" />
          <div className="p-4 sm:p-5">
            {data.outcomes.length === 0 ? (
              <p className="py-10 text-center text-xs text-warm-grey">No verification records in this range.</p>
            ) : (
              <DonutChart
                ariaLabel="Verification outcome distribution"
                centerLabel="records"
                segments={data.outcomes.map((row) => ({
                  label: CLASSIFICATION_META[row.classification as Classification]?.short ?? row.classification,
                  value: Number(row.count),
                  color: CLASS_COLORS[row.classification] ?? "#817D73",
                }))}
              />
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Regulatory alert trend" description="Alerts by publication month and provenance" />
          <div className="p-4 sm:p-5">
            <LineChart
              points={data.alertTrend.map((row) => ({
                label: `${row.month}-01`,
                values: { official: Number(row.official), other: Number(row.other) },
              }))}
              series={[
                { key: "official", label: "Official source", color: "#A52A32" },
                { key: "other", label: "Manual / simulated", color: "#B49353" },
              ]}
              ariaLabel="Alert publications by month"
              yUnit="alerts"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Frequently searched medicines" description="Most submitted or matched names in range" />
          <div className="p-4 sm:p-5">
            <HorizonBars rows={data.topMedicines.map((row) => ({ label: row.name, value: Number(row.count) }))} />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Manufacturer distribution" description="Active records by manufacturer" />
          <div className="p-4 sm:p-5">
            <HorizonBars rows={data.manufacturers.map((row) => ({ label: row.name, value: Number(row.count) }))} color="#24231F" />
          </div>
        </Card>
        <Card>
          <CardHeader title="OCR confidence" description="Processed scans in range" />
          <div className="p-4 sm:p-5">
            <BarChart
              bars={data.ocrBuckets.map((row) => ({ label: row.bucket, value: Number(row.count) }))}
              ariaLabel="OCR confidence distribution"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Expiry-related findings" description="Checks where the declared expiry was in the past" />
          <div className="p-4 sm:p-5">
            <p className="tnum font-serif text-[36px] leading-none text-ink">{number(data.expiryFindings)}</p>
            <p className="mt-2 text-[11px] leading-relaxed text-warm-grey">
              Count of conflicting expiry findings in range. A past expiry is a dispensing concern, not evidence of
              falsification.
            </p>
            <Link href={`/app/history?classification=potential_concern&from=${data.range.from}&to=${data.range.to}`} className="mt-3 inline-flex items-center gap-1 text-[10.5px] text-ink underline decoration-sand underline-offset-4">
              Review concern records <Icon name="arrowRight" size={10} />
            </Link>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Database completeness" description="Active reference records" />
          <div className="p-4 sm:p-5">
            <HorizonBars
              rows={data.completeness.map((row) => ({ label: row.bucket + " complete", value: Number(row.count) }))}
              color="#627B56"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Source coverage" description="Active records by provenance type" />
          <div className="p-4 sm:p-5">
            <DonutChart
              ariaLabel="Reference records by provenance type"
              centerLabel="records"
              segments={data.recordTypes.map((row) => ({
                label: RECORD_TYPE_META[row.record_type]?.label ?? row.record_type,
                value: Number(row.count),
                color: row.record_type === "official" ? "#627B56" : row.record_type === "simulated" ? "#B49353" : "#24231F",
              }))}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Verification activity by weekday" description="Distribution within range" />
          <div className="p-4 sm:p-5">
            <BarChart bars={data.weekday.map((row) => ({ label: row.day.slice(0, 3), value: Number(row.count) }))} ariaLabel="Verifications by weekday" />
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Data freshness" description="Last recorded synchronisation per source" />
        <div className="table-wrap border-0 rounded-none">
          <table className="data-table min-w-[640px]">
            <thead>
              <tr>
                <th>Source</th>
                <th>Status</th>
                <th>Last synchronised</th>
              </tr>
            </thead>
            <tbody>
              {data.freshness.map((row) => (
                <tr key={row.name}>
                  <td className="text-[12px] text-ink">{row.name}</td>
                  <td>
                    <Badge tone={row.status === "connected" ? "positive" : row.status === "no_api" ? "muted" : row.status === "error" ? "critical" : "warning"}>
                      {row.status.replace("_", " ")}
                    </Badge>
                  </td>
                  <td className="text-[11.5px] text-warm-grey">{row.last_synced_at ? formatDateTime(row.last_synced_at) : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-[10.5px] leading-relaxed text-warm-grey">{data.minSampleCaveat}</p>
    </div>
  );
}

function formatDateRange(from: string, to: string): string {
  const format = (value: string) =>
    new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  return `${format(from)} – ${format(to)}`;
}
