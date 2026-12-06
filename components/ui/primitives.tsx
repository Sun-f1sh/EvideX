import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cx } from "@/lib/format";
import { Icon, type IconName } from "./Icon";

type Variant = "gold" | "ink" | "outline" | "ghost" | "danger";

const VARIANT: Record<Variant, string> = {
  gold: "btn-gold",
  ink: "btn-ink",
  outline: "btn-outline",
  ghost: "btn-ghost",
  danger: "btn-danger",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  icon?: IconName;
  loading?: boolean;
}

export function Button({ variant = "ink", size = "md", icon, loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      className={cx("btn", VARIANT[variant], size === "sm" && "btn-sm", size === "lg" && "btn-lg", className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner size={size === "sm" ? 13 : 15} /> : icon ? <Icon name={icon} size={size === "sm" ? 14 : 16} /> : null}
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  variant = "ink",
  size = "md",
  icon,
  children,
  className,
  target,
}: {
  href: string;
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  icon?: IconName;
  children: ReactNode;
  className?: string;
  target?: string;
}) {
  const classes = cx("btn", VARIANT[variant], size === "sm" && "btn-sm", size === "lg" && "btn-lg", className);
  if (target || href.startsWith("http") || href.startsWith("/api/")) {
    return (
      <a href={href} target={target} rel={target === "_blank" ? "noreferrer noopener" : undefined} className={classes}>
        {icon ? <Icon name={icon} size={size === "sm" ? 14 : 16} /> : null}
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes}>
      {icon ? <Icon name={icon} size={size === "sm" ? 14 : 16} /> : null}
      {children}
    </Link>
  );
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={cx("animate-spin", className)} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.4" opacity="0.25" />
      <path d="M21 12a9 9 0 00-9-9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export type Tone = "critical" | "warning" | "positive" | "neutral" | "muted" | "gold";

const TONE: Record<Tone, string> = {
  critical: "border-crimson/25 bg-crimson-muted text-crimson",
  warning: "border-gold/40 bg-[#F7EFDE] text-[#7A5A20]",
  positive: "border-olive/25 bg-[#EDF1E8] text-olive",
  neutral: "border-sand bg-parchment text-ink-deep",
  muted: "border-sand bg-parchment-light text-warm-grey",
  gold: "border-gold/40 bg-gold-soft/25 text-[#7A5A20]",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[11px] font-medium leading-4",
        TONE[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("card", className)}>{children}</div>;
}

export function CardHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("card-header", className)}>
      <div className="min-w-0">
        <h3 className="font-serif text-lg leading-tight text-ink">{title}</h3>
        {description ? <p className="mt-1 text-xs leading-relaxed text-warm-grey">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>
        {label}
        {required ? <span className="ml-1 text-crimson">*</span> : null}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-crimson" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="hint">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input className={cx("input", invalid && "input-error", className)} aria-invalid={invalid || undefined} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx("select", className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx("textarea", className)} {...rest} />;
}

export function Stat({
  label,
  value,
  note,
  tone,
  icon,
  href,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: Tone;
  icon?: IconName;
  href?: string;
}) {
  const body = (
    <div className="card h-full p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-2xs font-medium uppercase tracking-[0.12em] text-warm-grey">{label}</p>
        {icon ? (
          <span className={cx("rounded-sm border p-1", tone ? TONE[tone] : TONE.muted)}>
            <Icon name={icon} size={14} />
          </span>
        ) : null}
      </div>
      <p className="tnum mt-3 font-serif text-[26px] leading-none text-ink">{value}</p>
      {note ? <p className="mt-2 text-[11px] leading-snug text-warm-grey">{note}</p> : null}
    </div>
  );
  if (href) {
    return (
      <Link href={href} className="block transition-colors hover:border-gold/50">
        {body}
      </Link>
    );
  }
  return body;
}

export function EmptyState({
  title,
  description,
  action,
  icon = "info",
  compact,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: IconName;
  compact?: boolean;
}) {
  return (
    <div className={cx("flex flex-col items-center justify-center text-center", compact ? "px-4 py-10" : "px-6 py-16")}>
      <span className="mb-3 rounded-full border border-sand bg-parchment-light p-2.5 text-warm-grey">
        <Icon name={icon} size={20} />
      </span>
      <h3 className="font-serif text-base text-ink">{title}</h3>
      {description ? <p className="mt-1.5 max-w-md text-xs leading-relaxed text-warm-grey">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} aria-hidden="true" />;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="max-w-2xl">
        {eyebrow ? <p className="eyebrow mb-2">{eyebrow}</p> : null}
        <h2 className="text-balance font-serif text-2xl leading-tight text-ink sm:text-[28px]">{title}</h2>
        {description ? <p className="mt-2 max-w-xl text-sm leading-relaxed text-warm-grey">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Alert({
  tone = "neutral",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const icon: IconName = tone === "critical" ? "warning" : tone === "positive" ? "check" : tone === "warning" ? "warning" : "info";
  return (
    <div className={cx("flex gap-3 rounded border px-4 py-3", TONE[tone], className)}>
      <Icon name={icon} size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 text-xs leading-relaxed">
        {title ? <p className="font-serif text-sm">{title}</p> : null}
        {children ? <div className={title ? "mt-1 opacity-90" : "opacity-90"}>{children}</div> : null}
      </div>
    </div>
  );
}

export function KeyValue({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="py-2">
      <dt className="text-2xs font-medium uppercase tracking-[0.1em] text-warm-grey">{label}</dt>
      <dd className={cx("mt-1 text-sm text-ink-deep", mono && "tnum font-mono text-[13px]")}>{children}</dd>
    </div>
  );
}

export function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="group border-b border-sand last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left font-serif text-lg text-ink transition-colors hover:text-ink-deep [&::-webkit-details-marker]:hidden">
        {summary}
        <Icon name="chevronDown" size={16} className="shrink-0 text-warm-grey transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <div className="pb-6 pr-8 text-sm leading-relaxed text-warm-grey">{children}</div>
    </details>
  );
}
