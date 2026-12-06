import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/site/PageHero";
import { ContactForm } from "@/components/site/ContactForm";
import { Card } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact the EvideX team about data partnerships, security disclosure, regulatory questions or platform access.",
};

type Params = Promise<Record<string, string | string[] | undefined>>;

export default async function ContactPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const topic = Array.isArray(params.topic) ? params.topic[0] : params.topic;

  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Speak to the team behind the evidence"
        description="Questions about the platform, a dataset, a security disclosure or a regulatory finding are read by the people who build and operate EvideX."
        aside={
          <Card className="p-5">
            <p className="eyebrow">Response</p>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-deep/80">
              Messages are stored in the platform inbox. This deployment runs in console mail mode, so no automated email is sent;
              expect a reply from a named team member rather than an auto-responder.
            </p>
            <div className="mt-3 border-t border-sand pt-3">
              <p className="text-[10px] uppercase tracking-[0.1em] text-warm-grey">Security disclosure</p>
              <p className="mt-1 text-[11px] leading-relaxed text-warm-grey">
                Report a vulnerability with reproduction steps. Please do not include live patient data or credentials.
              </p>
            </div>
          </Card>
        }
      />

      <section className="container-page grid gap-10 py-14 lg:grid-cols-[1.15fr_0.85fr] lg:py-20">
        <div>
          <h2 className="font-serif text-[24px] text-ink">Send a message</h2>
          <p className="mt-1.5 text-[12.5px] text-warm-grey">Fields marked required are validated before the request is sent.</p>
          <div className="mt-5">
            <ContactForm defaultTopic={topic} />
          </div>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="eyebrow">What we can help with</p>
            <ul className="mt-3 space-y-3">
              {[
                ["Platform access", "Roles, organisation accounts and professional access requests."],
                ["Data provenance", "Which sources are connected, what they cover and what they cannot establish."],
                ["Corrections", "Disputed records, incorrect attribution or a reference that should be archived."],
                ["Regulatory enquiries", "How an alert is represented, and why a draft is never treated as official."],
              ].map(([title, detail]) => (
                <li key={title} className="flex gap-2.5">
                  <Icon name="chevronRight" size={13} className="mt-1 shrink-0 text-gold" />
                  <div>
                    <p className="text-[12px] text-ink">{title}</p>
                    <p className="text-[11px] leading-relaxed text-warm-grey">{detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <p className="eyebrow">What we cannot do</p>
            <p className="mt-2 text-[11.5px] leading-relaxed text-warm-grey">
              EvideX does not certify authenticity, replace laboratory testing, or issue regulatory determinations. A message here
              cannot convert a reference match into a confirmation that a physical pack is genuine.
            </p>
            <Link href="/how-it-works" className="mt-3 inline-flex items-center gap-1 text-[11px] text-ink underline decoration-sand underline-offset-4 hover:decoration-gold">
              Read the methodology <Icon name="arrowUpRight" size={11} />
            </Link>
          </Card>

          <div className="rounded border border-sand bg-parchment px-4 py-3 text-[10.5px] leading-relaxed text-warm-grey">
            Messages are rate limited per network address. Submitted contact details are used only to respond to the enquiry and are
            retained under the platform retention policy.
          </div>
        </div>
      </section>
    </>
  );
}
