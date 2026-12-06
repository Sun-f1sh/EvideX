import type { Metadata } from "next";
import { PageHero } from "@/components/site/PageHero";
import { Card, LinkButton } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = {
  title: "About",
  description:
    "Why EvideX exists, the principles behind its evidence model, and what the platform deliberately does not claim.",
};

const PRINCIPLES = [
  {
    title: "Provenance is not optional",
    body: "Every medicine record, batch, alert and finding carries its source, retrieval time and record type. If a value cannot be attributed, it is not presented as evidence.",
  },
  {
    title: "Labels travel with data",
    body: "Simulated, administrator-entered, licensed and official-source records look different everywhere they appear — in tables, search results, verification reports and exports.",
  },
  {
    title: "Limitations are part of the result",
    body: "A classification without its limits invites over-reading. Every report states what the analysis did not and could not establish.",
  },
  {
    title: "No silent integration claims",
    body: "Where an authority publishes no usable machine-readable interface, the platform says so instead of fabricating a live feed or scraping in a way that misrepresents freshness.",
  },
  {
    title: "Access is enforced, not implied",
    body: "Role permissions are checked on the server for every mutation. Hiding a button is a convenience; the API is the boundary.",
  },
  {
    title: "Small samples stay small",
    body: "Analytics show counts with their date range and warn when the sample is too small to describe a trend, rather than dressing up a handful of records as a pattern.",
  },
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About EvideX"
        title={<>Medicine intelligence should make its reasoning inspectable.</>}
        description="EvideX is an independent medicine intelligence platform for verification evidence, regulatory alert monitoring and provenance-aware reference data. It exists because most tools answer a simpler question than the one that matters."
        aside={
          <Card className="p-5">
            <p className="eyebrow">Position</p>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-deep/80">
              Independent software platform. Not a regulator, laboratory, pharmacy or certification body.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <LinkButton href="/how-it-works" variant="outline" size="sm">
                Methodology
              </LinkButton>
              <LinkButton href="/data-sources" variant="ghost" size="sm">
                Sources
              </LinkButton>
            </div>
          </Card>
        }
      />

      <div className="container-page py-14 lg:py-20">
        <section className="grid gap-12 border-b border-sand pb-14 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <p className="eyebrow">Why we built it</p>
            <h2 className="mt-3 font-serif text-[30px] leading-tight text-ink">
              The gap between “no record” and “counterfeit”
            </h2>
            <div className="prose-editorial mt-5">
              <p>
                A pharmacist holding a pack with an unfamiliar batch number has very few honest options. Public recall
                databases are fragmented. Regulators publish PDFs. Manufacturer helplines are slow. Search results are full of
                confident assertions with no evidence.
              </p>
              <p>
                EvideX does not try to close that gap with a colour-coded verdict. It closes it with a record: here is what
                was submitted, here is what the available sources say, here is where they agree, here is where they conflict,
                here is what remains unknown.
              </p>
              <p>
                That record is more useful to a professional than a green tick — and much harder to misuse.
              </p>
            </div>
          </div>
          <div className="rounded border border-sand bg-paper p-6">
            <p className="eyebrow">The problem with certainty</p>
            <div className="mt-4 space-y-4">
              {[
                { claim: "“Match found — authentic.”", problem: "A name match establishes nothing about a physical pack." },
                { claim: "“No record — counterfeit.”", problem: "Public batch coverage is partial; legitimate batches are often missing." },
                { claim: "“Live regulatory feed.”", problem: "Many authorities publish only documents. Freshness claims must be verifiable." },
              ].map((row) => (
                <div key={row.claim} className="border-l-2 border-crimson/50 pl-4">
                  <p className="text-[13px] text-ink line-through decoration-crimson/40">{row.claim}</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-warm-grey">{row.problem}</p>
                </div>
              ))}
            </div>
            <p className="mt-5 border-t border-sand pt-4 text-[11px] leading-relaxed text-warm-grey">
              EvideX replaces each of these with a sourced, limited statement.
            </p>
          </div>
        </section>

        <section className="py-14">
          <p className="eyebrow">Operating principles</p>
          <h2 className="mt-3 font-serif text-[30px] leading-tight text-ink">Six rules the product follows</h2>
          <div className="mt-8 grid gap-px overflow-hidden rounded border border-sand bg-sand sm:grid-cols-2 lg:grid-cols-3">
            {PRINCIPLES.map((principle, index) => (
              <div key={principle.title} className="bg-paper p-5">
                <span className="tnum font-mono text-[10px] text-gold">0{index + 1}</span>
                <h3 className="mt-2 font-serif text-[18px] leading-snug text-ink">{principle.title}</h3>
                <p className="mt-2 text-[12px] leading-relaxed text-warm-grey">{principle.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-8 border-y border-sand py-12 lg:grid-cols-2">
          <div>
            <p className="eyebrow">Data ethics</p>
            <h2 className="mt-3 font-serif text-[26px] leading-tight text-ink">Sensitive inputs, minimal collection</h2>
            <ul className="mt-4 space-y-3">
              {[
                "SmartScan images are processed in the browser and are not uploaded.",
                "Only the extracted text and the fields you confirm are stored with a scan record.",
                "Uploads are type-checked and size-limited; no sensitive image is sent to a third-party OCR service.",
                "Verification history is scoped to the account that created it and can be deleted by that account.",
                "Administrative actions are audited with actor, action and affected entity.",
              ].map((item) => (
                <li key={item} className="flex gap-2.5 text-[12.5px] leading-relaxed text-ink-deep/80">
                  <Icon name="shield" size={14} className="mt-0.5 shrink-0 text-gold" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-crimson/20 bg-crimson-muted/40 p-6">
            <div className="flex items-center gap-2 text-crimson">
              <Icon name="warning" size={17} />
              <p className="text-2xs font-semibold uppercase tracking-[0.12em]">Independence and scope</p>
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-ink-deep/85">
              EvideX is not affiliated with, endorsed by, or certified by any regulator or manufacturer. It does not claim
              clinical validation, regulatory certification or guaranteed counterfeit detection.
            </p>
            <p className="mt-3 text-[13px] leading-relaxed text-ink-deep/85">
              Reference records are evidence inputs, not endorsements. Simulated records shipped with the platform are
              demonstration data and are labelled as such in every view.
            </p>
            <p className="mt-4 border-t border-crimson/15 pt-4 text-[12px] leading-relaxed text-ink-deep/75">
              For a suspected falsified medicine, contact the relevant regulatory authority and a qualified pharmacist.
              EvideX is not an emergency or clinical service.
            </p>
          </div>
        </section>

        <section className="flex flex-col items-start justify-between gap-6 pt-12 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-serif text-2xl text-ink">Questions about the platform or its data?</h2>
            <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-warm-grey">
              Data partnership, security disclosure and regulatory questions each reach a different review queue.
            </p>
          </div>
          <LinkButton href="/contact" variant="gold" icon="mail">
            Contact EvideX
          </LinkButton>
        </section>
      </div>
    </>
  );
}
