import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/site/PageHero";
import { Badge, Card, LinkButton } from "@/components/ui/primitives";
import { Icon, type IconName } from "@/components/ui/Icon";

export const metadata: Metadata = {
  title: "Capabilities",
  description:
    "Verification workspace, SmartScan OCR, medicine intelligence database, regulatory alerts, analytics, reports and administrator controls.",
};

const GROUPS: Array<{
  id: string;
  icon: IconName;
  eyebrow: string;
  title: string;
  body: string;
  features: string[];
  limits: string;
}> = [
  {
    id: "verification",
    icon: "verify",
    eyebrow: "01 · Verification",
    title: "An evidence record for every check",
    body: "The verification workspace accepts a medicine name, brand, batch, manufacturer, dates, licence, composition, strength and dosage form. It normalises each value, then scores agreement against active reference records using exact and fuzzy comparison.",
    features: [
      "Exact and fuzzy name, composition and manufacturer comparison",
      "Batch string normalisation with similarity scoring",
      "Expiry validation and manufacturing-date consistency",
      "Conflicting-field and missing-information detection",
      "Five distinct classifications, including Insufficient Information",
      "Every finding carries an explanation, a source and a limitation",
    ],
    limits: "A reference match does not authenticate a physical pack, and a missing batch is not evidence of falsification.",
  },
  {
    id: "smartscan",
    icon: "scan",
    eyebrow: "02 · SmartScan",
    title: "OCR that stays on your device",
    body: "SmartScan uses a WebAssembly OCR engine in the browser. It extracts the fields printed on a pack, scores each one, and hands the result to you for correction before anything enters a verification.",
    features: [
      "Drag and drop, file selection, or camera capture where supported",
      "Medicine, brand, composition, strength and dosage form extraction",
      "Batch, manufacturing date, expiry date and licence extraction",
      "Per-field confidence with uncertain values highlighted",
      "Editable fields and reprocessing without re-uploading",
      "Scan history retaining the exact recognised text",
    ],
    limits: "OCR reads what is printed. It cannot detect a convincing counterfeit label or verify print quality.",
  },
  {
    id: "database",
    icon: "database",
    eyebrow: "03 · Reference data",
    title: "Records that declare their own provenance",
    body: "The medicine database separates official-source, licensed, simulated and user-submitted records. Profiles show manufacturer, licence, batches, source attribution, completeness and the last update time.",
    features: [
      "Full-text search across names, brands, composition and manufacturers",
      "Filters for record type, status, source and data completeness",
      "Sorting and pagination for large result sets",
      "Batch-level records with expiry and recall status",
      "Completeness indicators computed from stored fields",
      "Explicit simulated and administrator-entered labelling",
    ],
    limits: "Public reference datasets carry partial batch coverage and cannot be treated as a complete register.",
  },
  {
    id: "alerts",
    icon: "alerts",
    eyebrow: "04 · Alert intelligence",
    title: "Issuer, date, severity and a traceable URL",
    body: "Alerts from documented official interfaces are ingested with their source reference and retrieval time. Administrators can record manual notices, which remain clearly marked as administrator-entered.",
    features: [
      "Recalls, quality defects, counterfeit warnings and regulatory notices",
      "Medicine-level and batch-level matching",
      "Severity, status and last-checked timestamps",
      "Search, filtering, and detailed alert views with source links",
      "Draft, active and archived alert states",
      "Ingestion logs, retries and failure inspection",
    ],
    limits: "An absent alert is not a clean bill of health; alert coverage varies by market and authority.",
  },
  {
    id: "analytics",
    icon: "analytics",
    eyebrow: "05 · Analytics",
    title: "Counts, not claims",
    body: "Analytics are computed from stored records over a date range: verification volume, outcome distribution, alert trends, frequently searched medicines, manufacturer distribution, expiry findings, OCR confidence and data completeness.",
    features: [
      "Configurable date range with comparative outcome counts",
      "Alert trend by month and verification level",
      "Frequently searched medicines and manufacturer distribution",
      "OCR confidence and database completeness distributions",
      "Source coverage and data freshness monitoring",
      "CSV export of underlying verification rows",
    ],
    limits: "Figures describe platform usage and stored data. They do not measure the prevalence of counterfeit medicines.",
  },
  {
    id: "admin",
    icon: "admin",
    eyebrow: "06 · Administration",
    title: "Operated, not improvised",
    body: "A separate console covers users, records, alerts, data sources, configuration and audit. All sensitive actions are server-authorised and logged; a role can never be elevated at or above the actor's own rank.",
    features: [
      "User search, role assignment, suspension and reactivation",
      "Medicine create, edit, archive, CSV import and export",
      "Alert review, validation, publication and archival",
      "Source enablement, connection tests and manual synchronisation",
      "Verification thresholds, OCR limits, retention and maintenance mode",
      "Append-only audit log and synchronisation job inspection",
    ],
    limits: "Configuration changes to verification thresholds are audited and require an authorised role.",
  },
];

export default function FeaturesPage() {
  return (
    <>
      <PageHero
        eyebrow="Capabilities"
        title={<>Everything needed to review medicine evidence, and nothing dressed up as certainty.</>}
        description="EvideX is organised around a single evidence model: identifiers, reference records, alerts, provenance and limitations. Each workspace below writes to that model rather than inventing its own truth."
        aside={
          <Card className="p-5">
            <p className="eyebrow">At a glance</p>
            <ul className="mt-3 space-y-2 text-[12.5px] text-ink-deep/80">
              {[
                "6 workspaces + administrator console",
                "5 verification classifications",
                "4 record provenances",
                "PDF and CSV evidence exports",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <Icon name="check" size={13} className="mt-0.5 shrink-0 text-olive" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-sand pt-3">
              <LinkButton href="/register" variant="gold" size="sm" className="w-full">
                Create an account
              </LinkButton>
            </div>
          </Card>
        }
      />

      <div className="container-page py-14 lg:py-20">
        <div className="space-y-14">
          {GROUPS.map((group, index) => (
            <section key={group.id} id={group.id} className="grid scroll-mt-24 gap-8 border-t border-sand pt-10 lg:grid-cols-[0.85fr_1.15fr] first:border-t-0 first:pt-0">
              <div>
                <div className="flex items-center gap-3">
                  <span className="rounded-sm border border-sand bg-paper p-2 text-gold">
                    <Icon name={group.icon} size={18} />
                  </span>
                  <p className="eyebrow">{group.eyebrow}</p>
                </div>
                <h2 className="mt-4 font-serif text-[26px] leading-tight text-ink sm:text-[30px]">{group.title}</h2>
                <p className="mt-3 text-[13.5px] leading-relaxed text-warm-grey">{group.body}</p>
                <div className="mt-5 rounded border border-crimson/15 bg-crimson-muted/60 px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-crimson">Limit</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-deep/80">{group.limits}</p>
                </div>
              </div>
              <Card>
                <ul className="divide-y divide-sand/70">
                  {group.features.map((feature) => (
                    <li key={feature} className="flex gap-3 px-5 py-3.5">
                      <Icon name="check" size={14} className="mt-0.5 shrink-0 text-olive" />
                      <span className="text-[12.5px] leading-relaxed text-ink-deep/85">{feature}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between border-t border-sand px-5 py-3">
                  <span className="tnum text-[10px] text-warm-grey">0{index + 1} / 06</span>
                  <Link
                    href={group.id === "admin" ? "/how-it-works" : `/app/${group.id === "verification" ? "verify" : group.id}`}
                    className="inline-flex items-center gap-1 text-[11px] text-ink underline decoration-sand underline-offset-4 hover:decoration-gold"
                  >
                    {group.id === "admin" ? "Read the method" : "Open workspace"}
                    <Icon name="arrowUpRight" size={12} />
                  </Link>
                </div>
              </Card>
            </section>
          ))}
        </div>

        <section className="mt-16 flex flex-col items-start justify-between gap-6 rounded border border-sand bg-ink px-6 py-8 text-paper sm:flex-row sm:items-center sm:px-8">
          <div>
            <h2 className="font-serif text-2xl">See the method behind the classifications</h2>
            <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-paper/60">
              Matching weights, thresholds, alert precedence and the limits of the evidence model, documented without marketing.
            </p>
          </div>
          <div className="flex gap-2">
            <LinkButton href="/how-it-works" variant="gold" size="sm">
              How it works
            </LinkButton>
            <LinkButton href="/data-sources" variant="outline" size="sm" className="border-paper/20 text-paper hover:bg-paper/10">
              Data sources
            </LinkButton>
          </div>
        </section>
      </div>
    </>
  );
}
