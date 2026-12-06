"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/ui/Logo";
import { Icon } from "@/components/ui/Icon";
import { cx } from "@/lib/format";

const NAV = [
  { href: "/features", label: "Features" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/data-sources", label: "Data Sources" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader({ signedIn, roleKey }: { signedIn: boolean; roleKey?: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const appHref = roleKey === "admin" || roleKey === "super_admin" ? "/admin" : "/app/dashboard";

  return (
    <header className="sticky top-0 z-50 border-b border-sand/80 bg-parchment-light/95 backdrop-blur">
      <div className="container-page flex h-[68px] items-center justify-between gap-6">
        <Wordmark />
        <nav className="hidden items-center gap-7 lg:flex" aria-label="Primary">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cx(
                "nav-link",
                pathname === item.href && "text-ink after:absolute after:-bottom-0.5 after:left-0 after:h-px after:w-full after:bg-gold"
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 sm:flex">
          {signedIn ? (
            <Link href={appHref} className="btn btn-ink btn-sm">
              Open workspace
              <Icon name="arrowRight" size={14} />
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm">
                Sign in
              </Link>
              <Link href="/register" className="btn btn-gold btn-sm">
                Get started
              </Link>
            </>
          )}
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm lg:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
        >
          <Icon name={open ? "close" : "menu"} size={20} />
        </button>
      </div>
      {open ? (
        <div id="mobile-nav" className="border-t border-sand bg-paper lg:hidden">
          <nav className="container-page flex flex-col py-3" aria-label="Mobile">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className="border-b border-sand/60 py-3 text-sm text-ink-deep last:border-b-0">
                {item.label}
              </Link>
            ))}
            <div className="flex gap-2 py-3">
              {signedIn ? (
                <Link href={appHref} className="btn btn-ink btn-sm flex-1">
                  Open workspace
                </Link>
              ) : (
                <>
                  <Link href="/login" className="btn btn-outline btn-sm flex-1">
                    Sign in
                  </Link>
                  <Link href="/register" className="btn btn-gold btn-sm flex-1">
                    Get started
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-sand bg-parchment">
      <div className="container-page py-14">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Wordmark />
            <p className="mt-4 max-w-xs text-[13px] leading-relaxed text-ink-deep/70">
              A medicine intelligence and verification platform for evidence-led review of medicine records, batches and
              regulatory alerts.
            </p>
            <p className="mt-4 max-w-xs rounded border border-sand/80 bg-parchment-light px-3 py-2 text-[11px] leading-relaxed text-warm-grey">
              EvideX supports evidence-based information review. It does not replace laboratory testing or regulatory
              confirmation of a product.
            </p>
          </div>
          <div>
            <p className="eyebrow mb-3">Platform</p>
            <ul className="space-y-2 text-[13px] text-ink-deep/80">
              <li><Link className="hover:text-ink" href="/features">Capabilities</Link></li>
              <li><Link className="hover:text-ink" href="/how-it-works">Verification method</Link></li>
              <li><Link className="hover:text-ink" href="/data-sources">Data sources</Link></li>
              <li><Link className="hover:text-ink" href="/app/database">Medicine database</Link></li>
            </ul>
          </div>
          <div>
            <p className="eyebrow mb-3">Company</p>
            <ul className="space-y-2 text-[13px] text-ink-deep/80">
              <li><Link className="hover:text-ink" href="/about">About EvideX</Link></li>
              <li><Link className="hover:text-ink" href="/contact">Contact</Link></li>
              <li><Link className="hover:text-ink" href="/contact?topic=security">Security disclosure</Link></li>
              <li><Link className="hover:text-ink" href="/contact?topic=data-partnership">Data partnerships</Link></li>
            </ul>
          </div>
          <div>
            <p className="eyebrow mb-3">Access</p>
            <ul className="space-y-2 text-[13px] text-ink-deep/80">
              <li><Link className="hover:text-ink" href="/login">Sign in</Link></li>
              <li><Link className="hover:text-ink" href="/register">Create an account</Link></li>
              <li><Link className="hover:text-ink" href="/forgot-password">Reset password</Link></li>
              <li><Link className="hover:text-ink" href="/app/settings">Account settings</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-sand pt-6 text-[11px] text-warm-grey sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} EvideX. Independent medicine intelligence platform.</p>
          <p className="max-w-xl sm:text-right">
            Reference records carry explicit provenance. Simulated and administrator-entered data are labelled wherever they appear.
          </p>
        </div>
      </div>
    </footer>
  );
}
