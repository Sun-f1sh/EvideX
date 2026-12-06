import type { ReactNode } from "react";

export function PageHero({
  eyebrow,
  title,
  description,
  aside,
}: {
  eyebrow: string;
  title: ReactNode;
  description: string;
  aside?: ReactNode;
}) {
  return (
    <section className="border-b border-sand bg-parchment">
      <div className="container-page grid gap-8 py-14 lg:grid-cols-[1.25fr_0.75fr] lg:items-end lg:py-20">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-3 max-w-3xl text-balance font-serif text-[34px] leading-[1.1] text-ink sm:text-[46px]">{title}</h1>
          <p className="mt-4 max-w-2xl text-pretty text-[14.5px] leading-relaxed text-ink-deep/75">{description}</p>
        </div>
        {aside ? <div className="lg:pb-1">{aside}</div> : null}
      </div>
    </section>
  );
}
