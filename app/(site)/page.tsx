import type { Metadata } from "next";
import Link from "next/link";
import { all } from "@/lib/db";
import { Badge, Card, Disclosure, LinkButton } from "@/components/ui/primitives";
import { Icon, type IconName } from "@/components/ui/Icon";
import { AlertsPreview, DatabasePreview, ReportPreview, ScanPreview, SourcesPreview } from "@/components/site/Previews";
import { RECORD_TYPE_META } from "@/lib/format";

export const metadata: Metadata = {
  title: "EvideX — Medicine intelligence, backed by evidence",
  description:
    "Medicine verification, regulatory intelligence and transparent evidence analysis in one platform. Every finding carries provenance, method and limitations.",
};

export const dynamic = "force-dynamic";

const CAPABILITIES: Array<{ icon: IconName; title: string; body: string; href: string }> = [
  {
    icon: "verify",
    title: "Verification workspace",
    body: "Compare a medicine, batch, manufacturer and composition against monitored reference records with exact and fuzzy matching, expiry validation and conflict detection.",
    href: "/app/verify",
  },
  {
    icon: "scan",
    title: "SmartScan OCR",
    body: "Extract name, batch, dates, strength and manufacturer from a pack photo on-device, with per-field confidence and an editable review step.",
    href: "/app/smartscan",
  },
  {
    icon: "database",
    title: "Medicine intelligence database",
    body: "Search records and batch data with provenance, completeness scoring, source attribution and explicit record-type labels.",
    href: "/app/database",
  },
  {
    icon: "alerts",
    title: "Regulatory alert monitoring",
    body: "Recalls, quality defects, counterfeit warnings and notices from official interfaces, with source URLs, severity and last-checked timestamps.",
    href: "/app/alerts",
  },
  {
    icon: "analytics",
    title: "Analytics and reporting",
    body: "Verification volume, outcome distribution, alert trends, source coverage and OCR confidence — computed from stored records, with sample-size caveats.",
    href: "/app/analytics",
  },
  {
    icon: "reports",
    title: "Evidence reports and audit",
    body: "Structured PDF/CSV reports containing matched and conflicting fields, sources searched, an evidence level, uncertainty and a non-authentication disclaimer.",
    href: "/app/reports",
  },
];

const STEPS = [
  {
    title: "Capture the identifiers",
    body: "Enter details manually or pre-fill them from a SmartScan extraction. OCR values stay marked as extracted until a person confirms them.",
  },
  {
    title: "Match against reference data",
    body: "The engine normalises names, batch strings and dates, then scores exact, fuzzy and batch-level agreement across active reference records.",
  },
  {
    title: "Check alert intelligence",
    body: "Medicine-level and batch-level alerts are matched separately, and official-source alerts are distinguished from administrator-entered or simulated records.",
  },
  {
    title: "Produce an evidence record",
    body: "Findings, sources searched, evidence level and limitations are written to a numbered report you can export to PDF or CSV.",
  },
];

const FAQ = [
  {
    q: "Does EvideX confirm whether a medicine is genuine?",
    a: "No. EvideX compares the details you submit against monitored reference datasets and alerts. It does not test a physical sample, verify packaging security features or confirm regulatory approval. A reference match is not proof of authenticity, and the absence of a match is not proof of falsification.",
  },
  {
    q: "What do the five classifications mean?",
    a: "Official Alert Found means an active alert from a monitored official source references the medicine or batch. Potential Concern means submitted details conflict with reference data or a non-official alert applies. No Matching Alert Found means a corroborating official or licensed record was found and no alert matched. Unverified Reference means no sufficiently reliable record matched. Insufficient Information means there was not enough detail to compare.",
  },
  {
    q: "Which datasets are connected today?",
    a: "The platform ingests FDA openFDA drug enforcement (recalls) and drug label records through documented public interfaces, and uses NLM RxNorm for name normalisation. CDSCO, NPPA and WHO do not publish usable public machine-readable APIs; that limitation is documented in the product rather than simulated. A curated simulated reference set ships with the deployment and is labelled everywhere it appears.",
  },
  {
    q: "Are the seeded medicines real records?",
    a: "The bundled reference entries, including Zincovit batch ZVT26190 (SIM-1013) and Chericof batch L60645 (SIM-1014), are simulated demonstration data. They are stored and displayed as simulated references and are never presented as officially authenticated medicines.",
  },
  {
    q: "Where do uploaded images go?",
    a: "SmartScan performs OCR in your browser using an on-device WebAssembly engine. The image is not uploaded to EvideX or to a third party; only the recognised text and the fields you confirm are stored with the scan record.",
  },
  {
    q: "How is access controlled?",
    a: "Authentication uses server-side sessions with scrypt password hashing. Every API route enforces role permissions on the server, administrators cannot assign roles at or above their own rank, and sensitive actions are written to an append-only audit log.",
  },
];

export default async function LandingPage() {
  const records = await all<{
    id: number;
    name: string;
    record_type: string;
    batch_number: string | null;
    manufacturer_name: string | null;
    updated_at: string;
  }>(
    `SELECT m.id, m.name, m.record_type, m.updated_at,
            (SELECT batch_number FROM batches b WHERE b.medicine_id = m.id ORDER BY b.id LIMIT 1) AS batch_number,
            man.name AS manufacturer_name
       FROM medicines m LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
      WHERE m.status = 'active'
      ORDER BY CASE m.name WHEN 'Zincovit' THEN 0 WHEN 'Chericof' THEN 1 ELSE 2 END, m.updated_at DESC
      LIMIT 4`
  );

  const alerts = await all<{
    id: number;
    title: string;
    authority: string;
    severity: string;
    publication_date: string | null;
    verification_level: string;
    alert_type: string;
  }>(
    `SELECT id, title, authority, severity, publication_date, verification_level, alert_type
       FROM regulatory_alerts WHERE status = 'active' ORDER BY publication_date DESC LIMIT 3`
  );

  const sources = await all<{
    key: string;
    name: string;
    kind: string;
    status: string;
    enabled: number;
    last_synced_at: string | null;
    reliability: string;
  }>("SELECT key, name, kind, status, enabled, last_synced_at, reliability FROM data_sources ORDER BY enabled DESC, id LIMIT 6");

  const simulatedCount = records.filter((record) => record.record_type === "simulated").length;

  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-sand bg-parchment-light">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-40" aria-hidden="true" />
        <div className="container-page relative grid gap-12 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-24">
          <div>
            <p className="eyebrow flex items-center gap-2">
              <span className="h-1 w-1 rounded-full bg-gold" aria-hidden="true" />
              Medicine intelligence · Evidence-led verification
            </p>
            <h1 className="mt-5 text-balance font-serif text-[38px] leading-[1.06] text-ink sm:text-[52px] lg:text-[58px]">
              Medicine intelligence,
              <br />
              backed by <span className="italic text-gold">evidence.</span>
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-[15px] leading-relaxed text-ink-deep/80">
              EvideX brings medicine verification, regulatory intelligence and transparent evidence analysis together in one
              platform. Every finding carries its source, its method and its limits.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <LinkButton href="/app/verify" variant="gold" size="lg" icon="verify">
                Verify a Medicine
              </LinkButton>
              <LinkButton href="/features" variant="outline" size="lg" icon="arrowRight">
                Explore the Platform
              </LinkButton>
            </div>
            <p className="mt-4 flex max-w-lg items-start gap-2 text-[11px] leading-relaxed text-warm-grey">
              <Icon name="lock" size={12} className="mt-0.5 shrink-0" />
              Workspace access requires an account. Reference records are provenance-labelled; simulated records are marked
              wherever they appear.
            </p>
            <dl className="mt-10 grid max-w-lg grid-cols-2 gap-x-6 gap-y-5 border-t border-sand pt-6 sm:grid-cols-4">
              {[
                ["5", "distinct outcomes"],
                ["3", "provenance classes"],
                ["0", "unlabelled simulations"],
                ["100%", "findings sourced"],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="tnum font-serif text-2xl leading-none text-ink">{value}</dt>
                  <dd className="mt-1 text-[10.5px] leading-snug text-warm-grey">{label}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="lg:pl-4">
            <ReportPreview />
          </div>
        </div>
      </section>

      {/* ── Positioning strip ─────────────────────────────────────────────── */}
      <section className="border-b border-sand bg-paper">
        <div className="container-page flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] font-medium text-ink-deep">
            Evidence layers, not verdicts — verification, alert intelligence and audit in one record.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="positive">Server-enforced roles</Badge>
            <Badge tone="neutral">Provenance per record</Badge>
            <Badge tone="warning">Simulated data labelled</Badge>
            <Link href="/how-it-works" className="ml-1 text-[11px] text-ink underline decoration-sand underline-offset-4 hover:decoration-gold">
              Read the method
            </Link>
          </div>
        </div>
      </section>

      {/* ── Introduction ─────────────────────────────────────────────────── */}
      <section className="border-b border-sand">
        <div className="container-page grid gap-12 py-16 lg:grid-cols-[0.9fr_1.1fr] lg:py-24">
          <div>
            <p className="eyebrow">Platform introduction</p>
            <h2 className="mt-3 text-balance font-serif text-[30px] leading-[1.15] text-ink sm:text-[38px]">
              A verification record,
              <br />
              not a <span className="italic text-gold">pronouncement.</span>
            </h2>
            <div className="mt-6 border-l-2 border-gold pl-4">
              <p className="font-serif text-[17px] leading-relaxed text-ink-deep">
                “The useful question is not ‘is this medicine real?’ but ‘what does the available evidence support, and where
                does it stop?’”
              </p>
              <p className="mt-2 text-[10.5px] uppercase tracking-[0.12em] text-warm-grey">EvideX evidence principle</p>
            </div>
          </div>
          <div className="prose-editorial max-w-2xl">
            <p>
              Medicine scrutiny fails in two opposite ways. A system that declares a product authentic from a name match is
              misleading; a system that declares it suspect from a missing record is unjust. EvideX is built to sit between
              those failures, with reference matching that shows its work.
            </p>
            <p>
              Each verification normalises what you submitted, compares it field by field against reference records and
              regulatory alerts, and records the outcome as one of five distinct classifications. Official-source alerts are
              separated from administrator-entered and simulated records, so the strength of a claim is never ambiguous.
            </p>
            <p>
              The result is a report that a pharmacist, analyst or compliance reviewer can read critically: matched fields,
              conflicting fields, missing information, cited sources, a categorical evidence level and an explicit statement of
              what the analysis cannot establish.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <LinkButton href="/about" variant="outline" size="sm">
                About the platform
              </LinkButton>
              <LinkButton href="/data-sources" variant="ghost" size="sm" icon="external">
                See source coverage
              </LinkButton>
            </div>
          </div>
        </div>
      </section>

      {/* ── Capabilities ─────────────────────────────────────────────────── */}
      <section className="border-b border-sand bg-paper">
        <div className="container-page py-16 lg:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xl">
              <p className="eyebrow">Core capabilities</p>
              <h2 className="mt-3 font-serif text-[30px] leading-tight text-ink sm:text-[36px]">Built around the evidence</h2>
              <p className="mt-3 text-sm leading-relaxed text-warm-grey">
                Six connected workspaces, one evidence model. Each capability writes to the same provenance-aware record so
                nothing is asserted without its source.
              </p>
            </div>
            <LinkButton href="/features" variant="outline" size="sm" icon="arrowRight">
              Full capability detail
            </LinkButton>
          </div>
          <div className="mt-10 grid border-t border-sand sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((capability, index) => (
              <Link
                key={capability.title}
                href={capability.href}
                className="group flex flex-col border-b border-sand px-0 py-7 transition-colors hover:bg-parchment-light sm:px-6 sm:odd:border-r lg:[&:nth-child(3n)]:border-r-0 lg:[&:nth-child(2n)]:border-r"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-sm border border-sand bg-parchment-light p-2 text-ink-deep transition-colors group-hover:border-gold/50 group-hover:text-ink">
                    <Icon name={capability.icon} size={17} />
                  </span>
                  <span className="tnum text-[10px] text-warm-grey">0{index + 1}</span>
                </div>
                <h3 className="mt-4 font-serif text-[19px] leading-snug text-ink">{capability.title}</h3>
                <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-warm-grey">{capability.body}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-medium text-ink">
                  Open workspace
                  <Icon name="arrowUpRight" size={12} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── How verification works ───────────────────────────────────────── */}
      <section className="border-b border-sand">
        <div className="container-page py-16 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="eyebrow">How verification works</p>
              <h2 className="mt-3 text-balance font-serif text-[30px] leading-tight text-ink sm:text-[36px]">
                Four steps, each with a visible record
              </h2>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-warm-grey">
                The engine is deterministic and explainable. The same inputs and thresholds produce the same classification,
                and every threshold is configurable by an authorised administrator.
              </p>
              <div className="mt-6 rounded border border-sand bg-paper p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-crimson">What it cannot do</p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-ink-deep/80">
                  It cannot test a sample, inspect holograms or confirm that a specific pack left a licensed facility. Those
                  require laboratory analysis or regulatory confirmation.
                </p>
              </div>
            </div>
            <ol className="relative space-y-0 border-l border-sand pl-0">
              {STEPS.map((step, index) => (
                <li key={step.title} className="relative border-b border-sand py-6 pl-8 last:border-b-0 first:pt-0 last:pb-0">
                  <span className="absolute -left-[13px] top-6 flex h-[26px] w-[26px] items-center justify-center rounded-full border border-sand bg-paper text-[10px] font-medium text-gold first:top-0">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="font-serif text-[19px] text-ink">{step.title}</h3>
                  <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-warm-grey">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ── SmartScan ────────────────────────────────────────────────────── */}
      <section className="border-b border-sand bg-ink text-paper">
        <div className="container-page grid gap-12 py-16 lg:grid-cols-2 lg:items-center lg:py-20">
          <div>
            <p className="text-2xs font-medium uppercase tracking-[0.16em] text-gold-soft">SmartScan OCR</p>
            <h2 className="mt-3 font-serif text-[30px] leading-tight sm:text-[36px]">Read the pack. Keep the image private.</h2>
            <p className="mt-4 max-w-lg text-[13.5px] leading-relaxed text-paper/70">
              SmartScan runs a WebAssembly OCR engine inside the browser. The pack image is never uploaded; only the
              recognised text and the fields you confirm are stored. Extracted values arrive with per-field confidence,
              uncertainty highlighting and a review step before anything is verified.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                "Medicine name, batch, dates, strength, composition, manufacturer and licence fields",
                "Per-field confidence with low-confidence values flagged for confirmation",
                "Editable extraction, reprocessing and a scan history with the exact text retained",
                "Drag and drop, file selection or camera capture where the browser supports it",
              ].map((item) => (
                <li key={item} className="flex gap-2.5 text-[12.5px] leading-relaxed text-paper/75">
                  <Icon name="check" size={14} className="mt-0.5 shrink-0 text-gold" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-paper/10 bg-paper/5 p-1">
            <div className="overflow-hidden rounded-sm bg-parchment-light text-ink">
              <ScanPreview />
            </div>
            <p className="px-3 py-2.5 text-[10px] text-paper/50">
              Sample extraction shown. OCR output is always treated as extracted text, never as verified data.
            </p>
          </div>
        </div>
      </section>

      {/* ── Database + alerts ────────────────────────────────────────────── */}
      <section className="border-b border-sand">
        <div className="container-page py-16 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <p className="eyebrow">Medicine intelligence database</p>
              <h2 className="mt-3 font-serif text-[28px] leading-tight text-ink">Records that declare what they are</h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-warm-grey">
                Official-source, licensed, simulated and user-submitted records are separate types. Every profile shows its
                source, retrieval time, completeness and batch coverage — so a simulated reference can never pass for an
                authenticated medicine.
              </p>
              <div className="mt-5">
                <DatabasePreview records={records} />
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-warm-grey">
                {simulatedCount > 0
                  ? `${simulatedCount} of the preview rows are simulated references, including the required Zincovit and Chericof entries.`
                  : "Preview rows are drawn from this deployment's stored records."}
              </p>
            </div>
            <div>
              <p className="eyebrow">Regulatory alert monitoring</p>
              <h2 className="mt-3 font-serif text-[28px] leading-tight text-ink">Alerts with an issuer and a URL</h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-warm-grey">
                Recalls, quality defects, counterfeit warnings and notices carry the issuing authority, publication date,
                severity and a traceable source. A manual alert is recorded as administrator-entered; only ingested records
                from documented official interfaces are marked official-source.
              </p>
              <div className="mt-5">
                <AlertsPreview alerts={alerts} />
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-warm-grey">
                Alerts are matched at medicine and batch level. A missing alert is never interpreted as a clean bill of health.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Reports ──────────────────────────────────────────────────────── */}
      <section className="border-b border-sand bg-paper">
        <div className="container-page grid gap-12 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:py-20">
          <div>
            <p className="eyebrow">Evidence-based verification reports</p>
            <h2 className="mt-3 font-serif text-[28px] leading-tight text-ink sm:text-[34px]">
              A report you can defend in a review
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-warm-grey">
              Every verification generates a numbered report with the submitted details, the matched record, matching and
              conflicting fields, applicable alerts, cited sources, evidence level and the non-authentication
              disclaimer. Exports are generated from stored data, not screenshots.
            </p>
            <div className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {[
                "Unique report and request identifiers",
                "Field-by-field submitted vs reference comparison",
                "Official vs administrator-entered alert labels",
                "Source URLs and retrieval timestamps",
                "Categorical evidence level, never an authenticity percentage",
                "PDF and CSV export, plus audit trail",
              ].map((item) => (
                <p key={item} className="flex gap-2 text-[12px] leading-relaxed text-ink-deep/80">
                  <Icon name="check" size={13} className="mt-0.5 shrink-0 text-olive" />
                  {item}
                </p>
              ))}
            </div>
          </div>
          <Card className="self-start p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Report anatomy</p>
            <ol className="mt-3 space-y-2.5">
              {[
                ["01", "Masthead and report number"],
                ["02", "Outcome and evidence level"],
                ["03", "Submitted identifiers"],
                ["04", "Field-by-field comparison"],
                ["05", "Applicable alerts and sources"],
                ["06", "Limitations and disclaimer"],
              ].map(([number, label]) => (
                <li key={number} className="flex items-center gap-3 border-b border-sand/70 pb-2.5 last:border-b-0 last:pb-0">
                  <span className="tnum font-mono text-[10px] text-gold">{number}</span>
                  <span className="text-[12px] text-ink-deep">{label}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 rounded border border-gold/30 bg-gold-soft/10 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-deep/75">
              Reports state plainly that EvideX is not a laboratory test and does not confirm regulatory approval.
            </div>
          </Card>
        </div>
      </section>

      {/* ── Data source transparency ─────────────────────────────────────── */}
      <section className="border-b border-sand">
        <div className="container-page py-16 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div>
              <p className="eyebrow">Data source transparency</p>
              <h2 className="mt-3 font-serif text-[28px] leading-tight text-ink sm:text-[34px]">
                Connected, documented, or openly unavailable
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-warm-grey">
                EvideX only claims an integration when one exists. Sources with no public machine-readable interface are
                listed as such, and manual records are labelled administrator-entered rather than dressed up as live data.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Badge tone="positive">Connected</Badge>
                <Badge tone="muted">No public API</Badge>
                <Badge tone="warning">Rate limited</Badge>
                <Badge tone="critical">Error</Badge>
              </div>
              <div className="mt-6">
                <LinkButton href="/data-sources" variant="outline" size="sm" icon="external">
                  Full source register
                </LinkButton>
              </div>
            </div>
            <SourcesPreview sources={sources} />
          </div>
        </div>
      </section>

      {/* ── Security ─────────────────────────────────────────────────────── */}
      <section className="border-b border-sand bg-parchment">
        <div className="container-page py-16 lg:py-20">
          <div className="max-w-xl">
            <p className="eyebrow">Security and privacy</p>
            <h2 className="mt-3 font-serif text-[28px] leading-tight text-ink sm:text-[34px]">
              Access is enforced where it matters
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-deep/75">
              Roles are checked on the server for every route and every mutation. The interface may hide an action, but the
              API never relies on that.
            </p>
          </div>
          <div className="mt-10 grid gap-px overflow-hidden rounded border border-sand bg-sand sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: "shield" as IconName,
                title: "Server-side authorisation",
                body: "Every API route resolves the session and checks the required permission before touching data.",
              },
              {
                icon: "lock" as IconName,
                title: "Scrypt and httpOnly sessions",
                body: "Passwords are salted and hashed with scrypt; session cookies are httpOnly, SameSite=Lax and expire.",
              },
              {
                icon: "scan" as IconName,
                title: "On-device OCR",
                body: "Pack images are processed in the browser. Only extracted text and confirmed fields are stored.",
              },
              {
                icon: "file" as IconName,
                title: "Append-only audit",
                body: "Logins, role changes, record writes, syncs and configuration changes are recorded with actor and metadata.",
              },
            ].map((item) => (
              <div key={item.title} className="bg-paper p-5">
                <Icon name={item.icon} size={18} className="text-gold" />
                <h3 className="mt-3 font-serif text-[16px] text-ink">{item.title}</h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-warm-grey">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <section className="border-b border-sand bg-paper">
        <div className="container-page grid gap-10 py-16 lg:grid-cols-[0.7fr_1.3fr] lg:py-20">
          <div>
            <p className="eyebrow">Frequently asked questions</p>
            <h2 className="mt-3 font-serif text-[28px] leading-tight text-ink">Plain answers about limits</h2>
            <p className="mt-3 text-sm leading-relaxed text-warm-grey">
              If a claim is not supported by a source or a method, EvideX does not make it.
            </p>
            <div className="mt-5">
              <LinkButton href="/contact" variant="outline" size="sm" icon="mail">
                Ask a different question
              </LinkButton>
            </div>
          </div>
          <div className="border-t border-sand">
            {FAQ.map((item) => (
              <Disclosure key={item.q} summary={item.q}>
                {item.a}
              </Disclosure>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────────────── */}
      <section className="bg-ink text-paper">
        <div className="container-page flex flex-col items-start justify-between gap-8 py-16 sm:flex-row sm:items-center">
          <div>
            <p className="text-2xs font-medium uppercase tracking-[0.16em] text-gold-soft">Start with evidence</p>
            <h2 className="mt-3 max-w-xl font-serif text-[30px] leading-tight sm:text-[36px]">
              Verify a medicine and read what the record actually supports.
            </h2>
            <p className="mt-2 max-w-lg text-[13px] leading-relaxed text-paper/60">
              Create an account to run verifications, keep a history and export evidence reports. Simulated references remain
              clearly labelled throughout.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <LinkButton href="/register" variant="gold" size="lg">
              Create an account
            </LinkButton>
            <Link href="/login" className="text-[11px] text-paper/60 underline decoration-paper/20 underline-offset-4 hover:text-paper">
              Already have access? Sign in
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
