import Link from "next/link";
import { Wordmark } from "@/components/ui/Logo";
import { Icon } from "@/components/ui/Icon";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[0.95fr_1.05fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-ink px-12 py-10 text-paper lg:flex">
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]" aria-hidden="true">
          <div className="absolute -right-24 top-24 h-72 w-72 rounded-full border border-paper" />
          <div className="absolute -right-10 top-40 h-72 w-72 rounded-full border border-paper" />
          <div className="absolute bottom-0 left-10 right-10 h-px bg-paper" />
        </div>
        <div className="relative">
          <Link href="/" className="inline-flex items-center gap-2.5" aria-label="EvideX home">
            <span className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-sm border border-gold/60 bg-paper text-ink">
              <span className="font-serif text-[17px] leading-none">E</span>
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-serif text-[20px]">
                EvideX<span className="text-gold">.</span>
              </span>
              <span className="mt-[3px] text-[9px] uppercase tracking-[0.2em] text-paper/40">Medicine intelligence</span>
            </span>
          </Link>
        </div>

        <div className="relative max-w-md">
          <p className="text-2xs font-medium uppercase tracking-[0.18em] text-gold-soft">Evidence, not assertion</p>
          <blockquote className="mt-5 font-serif text-[30px] leading-[1.25] text-paper">
            “The record should show what matched, what conflicted, what is missing — and where the evidence stops.”
          </blockquote>
          <p className="mt-4 text-[11px] uppercase tracking-[0.12em] text-paper/40">EvideX evidence principle</p>

          <ul className="mt-10 space-y-3.5 border-t border-paper/10 pt-7">
            {[
              "Server-enforced roles on every route",
              "On-device OCR — images are never uploaded",
              "Provenance labels on every record",
              "Append-only audit trail",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-paper/65">
                <Icon name="check" size={13} className="mt-0.5 shrink-0 text-gold" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative max-w-sm text-[10.5px] leading-relaxed text-paper/40">
          EvideX supports evidence-based information review. It does not replace laboratory testing or regulatory
          confirmation of a medicine.
        </p>
      </aside>

      <main id="main" className="flex min-h-screen flex-col bg-parchment-light">
        <div className="flex items-center justify-between px-5 py-5 sm:px-8">
          <div className="lg:hidden">
            <Wordmark />
          </div>
          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-warm-grey transition-colors hover:text-ink"
          >
            <Icon name="chevronLeft" size={12} />
            Back to website
          </Link>
        </div>
        <div className="flex flex-1 items-start justify-center px-5 pb-12 pt-4 sm:items-center sm:px-8 sm:pt-0">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
        <div className="px-5 pb-6 text-center text-[10.5px] leading-relaxed text-warm-grey sm:px-8">
          Protected workspace. Sessions expire after seven days; failed sign-ins are rate limited and audited.
        </div>
      </main>
    </div>
  );
}
