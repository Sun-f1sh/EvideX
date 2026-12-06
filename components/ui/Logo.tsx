import Link from "next/link";
import { cx } from "@/lib/format";

export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-sm border border-gold/60 bg-ink text-paper"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="font-serif leading-none" style={{ fontSize: size * 0.56, marginTop: -1 }}>
        E
      </span>
      <span className="absolute inset-[3px] rounded-[1px] border border-gold/25" />
    </span>
  );
}

export function Wordmark({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cx("group inline-flex items-center gap-2.5", className)} aria-label="EvideX home">
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="font-serif text-[20px] tracking-tight text-ink">
          EvideX<span className="text-gold">.</span>
        </span>
        <span className="mt-[3px] text-[9px] font-medium uppercase tracking-[0.2em] text-warm-grey">Medicine intelligence</span>
      </span>
    </Link>
  );
}
