import type { Metadata } from "next";
import { PageHero } from "@/components/site/PageHero";
import { Badge, Card, LinkButton } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { CLASSIFICATION_META } from "@/lib/format";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "The EvideX verification method: normalisation, evidence gates, traceable alert matching, five classifications and explicit limitations.",
};

const OUTCOMES = ["official_alert", "potential_concern", "no_alert_found", "unverified_reference", "insufficient_information"] as const;

export default function HowItWorksPage() {
  return (
    <>
      <PageHero
        eyebrow="Methodology"
        title={<>The method is the product.</>}
        description="EvideX does not return a verdict. It returns a structured comparison: what matched, what conflicted, what was missing, which source supports each finding, and what the analysis cannot establish."
        aside={
          <div className="rounded border border-sand bg-paper p-5">
            <p className="eyebrow">Design rule</p>
            <p className="mt-2 font-serif text-[17px] leading-relaxed text-ink">
              Never let the absence of evidence be read as evidence of absence — or presence.
            </p>
          </div>
        }
      />

      <div className="container-page py-14 lg:py-20">
        <section className="grid gap-10 border-b border-sand pb-14 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">Step 1</p>
            <h2 className="mt-2 font-serif text-[28px] leading-tight text-ink">Normalisation before comparison</h2>
            <p className="mt-3 text-[13.5px] leading-relaxed text-warm-grey">
              Packaging text is noisy. EvideX canonicalises names by lowercasing, removing punctuation and diacritics, and
              collapsing whitespace. Batch numbers are reduced to uppercase alphanumerics so <span className="font-mono text-ink-deep">L-60645</span>{" "}
              and <span className="font-mono text-ink-deep">L60645</span> compare equal. Dates are parsed from day-first,
              month-first, month-name and year-month shapes, and month-precision expiry dates are resolved to the end of the
              month.
            </p>
          </div>
          <Card className="p-5">
            <pre className="overflow-x-auto text-[11px] leading-relaxed text-ink-deep/80">
{`submitted:  "Chericof Syrup  L-60645"   expiry "04/2027"
normalised: name "chericof syrup"
            batch "L60645"
            expiry "2027-04-30" (month precision)`}
            </pre>
            <p className="mt-3 border-t border-sand pt-3 text-[11px] text-warm-grey">
              Normalisation is deterministic and applied identically to submitted values and stored references.
            </p>
          </Card>
        </section>

        <section className="grid gap-10 border-b border-sand py-14 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">Step 2</p>
            <h2 className="mt-2 font-serif text-[28px] leading-tight text-ink">Identity first, comparisons second</h2>
            <p className="mt-3 text-[13.5px] leading-relaxed text-warm-grey">
              Classification is not a weighted sum. A high name similarity cannot outvote a contradicting batch,
              manufacturer, strength or composition. The engine first resolves which reference product the submission could
              describe, then compares each field and applies documented decision gates. Batch agreement is exact after
              normalisation; a near match is reported as a discrepancy, never as a match.
            </p>
          </div>
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-sand bg-parchment-light">
                  <th className="px-4 py-2.5 text-left text-2xs uppercase tracking-[0.1em] text-warm-grey">Check</th>
                  <th className="px-4 py-2.5 text-left text-2xs uppercase tracking-[0.1em] text-warm-grey">Rule</th>
                  <th className="px-4 py-2.5 text-left text-2xs uppercase tracking-[0.1em] text-warm-grey">When it fails</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Product identity", "Normalised exact name or brand, or a distinctive phrase with corroboration", "Ambiguity becomes Insufficient Information"],
                  ["Batch number", "Exact after normalisation; one-character differences are only near matches", "Near match: manual review; absent: no batch reference"],
                  ["Manufacturer", "Legal-suffix-normalised firm comparison", "Explicit discrepancy, not proof of falsification"],
                  ["Composition, strength, form", "Ingredient set, numeric dose tokens, dosage-form family", "Potential discrepancy requiring verification"],
                  ["Regulatory alert", "Traceable official source, matching product and scope, no contradictory firm or dose", "Excluded and listed with its reason"],
                  ["Simulated / user data", "Never evidence", "Excluded from classification; shown as demonstration"],
                ].map(([check, rule, failure]) => (
                  <tr key={check} className="border-b border-sand/60 last:border-b-0">
                    <td className="px-4 py-2.5 text-[12.5px] text-ink">{check}</td>
                    <td className="px-4 py-2.5 text-[11.5px] text-ink-deep">{rule}</td>
                    <td className="px-4 py-2.5 text-[11.5px] text-warm-grey">{failure}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-sand bg-parchment-light px-4 py-2.5 text-[10.5px] text-warm-grey">
              Thresholds are configurable and audited. The engine is deterministic: the same inputs and settings produce the
              same result. No numeric match score is presented as confidence.
            </p>
          </Card>
        </section>

        <section className="py-14">
          <p className="eyebrow">Step 3</p>
          <h2 className="mt-2 font-serif text-[28px] leading-tight text-ink">Alert precedence and classification</h2>
          <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-warm-grey">
            Only a traceable enforcement record from a source classified as official can produce an official alert outcome.
            The record must carry an authority, identifier, publication date and valid source URL. Batch-specific notices
            apply only to the exact batch; product and manufacturer scope are handled separately. Alerts that resemble the
            product but cannot be tied to it are listed with the reason they were not applied.
          </p>
          <div className="mt-8 grid gap-px overflow-hidden rounded border border-sand bg-sand md:grid-cols-2 lg:grid-cols-3">
            {OUTCOMES.map((key) => {
              const meta = CLASSIFICATION_META[key];
              return (
                <div key={key} className="bg-paper p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-[17px] text-ink">{meta.label}</h3>
                    <Badge tone={meta.tone}>{meta.short}</Badge>
                  </div>
                  <p className="mt-2 text-[12px] leading-relaxed text-warm-grey">{meta.description}</p>
                  <p className="mt-3 border-t border-sand pt-2 text-[10.5px] leading-relaxed text-ink-deep/60">
                    {key === "official_alert" && "Traceable official enforcement record with established product and batch scope."}
                    {key === "potential_concern" && "Identity conflict, near batch, expired date, or administrator-entered review note."}
                    {key === "no_alert_found" && "Single reference product matched and no applicable official alert was found."}
                    {key === "unverified_reference" && "No reference match, batch not covered, or only simulated/user data."}
                    {key === "insufficient_information" && "No usable identifier, or several reference products match."}
                  </p>
                </div>
              );
            })}
            <div className="bg-parchment p-5">
              <h3 className="font-serif text-[17px] text-ink">Evidence level</h3>
              <p className="mt-2 text-[12px] leading-relaxed text-warm-grey">
                Results carry a categorical evidence level: official alert, corroborated reference, partial reference,
                demonstration only, no reference evidence, or insufficient evidence. It states what the searched sources
                could establish.
              </p>
              <p className="mt-3 border-t border-sand pt-2 text-[10.5px] leading-relaxed text-ink-deep/60">
                It is not a score and not a statistical probability that a medicine is genuine.
              </p>
            </div>
          </div>
        </section>

        <section className="grid gap-8 border-t border-sand pt-12 lg:grid-cols-2">
          <div className="rounded border border-crimson/20 bg-crimson-muted/50 p-6">
            <div className="flex items-center gap-2 text-crimson">
              <Icon name="warning" size={17} />
              <p className="text-2xs font-semibold uppercase tracking-[0.12em]">What EvideX does not do</p>
            </div>
            <ul className="mt-4 space-y-2.5 text-[12.5px] leading-relaxed text-ink-deep/80">
              {[
                "It does not test a physical sample for identity, potency or impurities.",
                "It does not inspect packaging security features, holograms or print quality.",
                "It does not confirm that a product is approved in your market.",
                "It does not treat a missing record as proof of falsification.",
                "It does not claim coverage of every manufacturer or batch.",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-crimson" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-sand bg-paper p-6">
            <div className="flex items-center gap-2 text-olive">
              <Icon name="check" size={17} />
              <p className="text-2xs font-semibold uppercase tracking-[0.12em]">What it does do</p>
            </div>
            <ul className="mt-4 space-y-2.5 text-[12.5px] leading-relaxed text-ink-deep/80">
              {[
                "Compare submitted identifiers against provenance-labelled reference data.",
                "Surface conflicts, missing details and applicable alerts with sources.",
                "Distinguish official-source records from administrator-entered and simulated ones.",
                "Persist a reproducible, exportable evidence record for each check.",
                "Log administrative actions in an append-only audit trail.",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <Icon name="check" size={13} className="mt-0.5 shrink-0 text-olive" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mt-12 flex flex-col items-start justify-between gap-5 border-t border-sand pt-10 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-serif text-xl text-ink">Run a verification and read the findings</h2>
            <p className="mt-1 text-[12.5px] text-warm-grey">Sign in, submit identifiers, and export the evidence record.</p>
          </div>
          <div className="flex gap-2">
            <LinkButton href="/app/verify" variant="gold" size="sm">
              Verify a medicine
            </LinkButton>
            <LinkButton href="/data-sources" variant="outline" size="sm">
              Source register
            </LinkButton>
          </div>
        </section>
      </div>
    </>
  );
}
