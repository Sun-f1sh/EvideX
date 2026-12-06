"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LogoMark } from "@/components/ui/Logo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/primitives";
import { api } from "@/lib/client";
import { cx, roleTone } from "@/lib/shell";

export interface ShellUser {
  id: number;
  name: string;
  email: string;
  roleKey: string;
  roleName: string;
  organisation: string | null;
  emailVerified: boolean;
}

const NAV: Array<{ href: string; label: string; icon: IconName; permission?: string }> = [
  { href: "/app/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/app/verify", label: "Verify Medicine", icon: "verify" },
  { href: "/app/smartscan", label: "SmartScan", icon: "scan" },
  { href: "/app/database", label: "Medicine Database", icon: "database" },
  { href: "/app/alerts", label: "Regulatory Alerts", icon: "alerts" },
  { href: "/app/analytics", label: "Intelligence Analytics", icon: "analytics" },
  { href: "/app/history", label: "Verification History", icon: "history" },
  { href: "/app/reports", label: "Reports", icon: "reports" },
  { href: "/app/sources", label: "Data Sources", icon: "sources" },
  { href: "/app/settings", label: "Profile & Settings", icon: "settings" },
];

export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const active = NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  const isAdmin = ["admin", "super_admin"].includes(user.roleKey);

  const signOut = async () => {
    setSigningOut(true);
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      // A failed sign-out still clears the UI; the cookie is httpOnly and expires.
    }
    router.push("/");
    router.refresh();
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-[60px] items-center border-b border-sand px-4">
        <Link href="/app/dashboard" className="inline-flex items-center gap-2.5" aria-label="EvideX workspace">
          <LogoMark size={26} />
          <span className="flex flex-col leading-none">
            <span className="font-serif text-[17px] text-ink">
              EvideX<span className="text-gold">.</span>
            </span>
            <span className="mt-[2px] text-[8px] uppercase tracking-[0.18em] text-warm-grey">Workspace</span>
          </span>
        </Link>
      </div>
      <nav className="scrollbar-thin flex-1 overflow-y-auto px-2 py-3" aria-label="Workspace">
        <p className="px-3 pb-2 pt-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-warm-grey/80">Intelligence</p>
        <ul className="space-y-0.5">
          {NAV.slice(0, 8).map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                data-active={pathname === item.href || pathname.startsWith(`${item.href}/`)}
                className="sidebar-link"
              >
                <Icon name={item.icon} size={15} className="shrink-0 opacity-70" />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="px-3 pb-2 pt-5 text-[9px] font-semibold uppercase tracking-[0.16em] text-warm-grey/80">Platform</p>
        <ul className="space-y-0.5">
          {NAV.slice(8).map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                data-active={pathname === item.href || pathname.startsWith(`${item.href}/`)}
                className="sidebar-link"
              >
                <Icon name={item.icon} size={15} className="shrink-0 opacity-70" />
                {item.label}
              </Link>
            </li>
          ))}
          {isAdmin ? (
            <li>
              <Link href="/admin" className="sidebar-link mt-2 border border-sand/80 bg-parchment-light">
                <Icon name="admin" size={15} className="shrink-0 text-gold" />
                Administrator console
                <Icon name="arrowUpRight" size={11} className="ml-auto opacity-50" />
              </Link>
            </li>
          ) : null}
        </ul>
      </nav>
      <div className="border-t border-sand p-3">
        <div className="flex items-center gap-2.5 rounded px-1 py-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sand bg-parchment text-[11px] font-medium text-ink">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-medium text-ink">{user.name}</p>
            <p className="truncate text-[10px] text-warm-grey">{user.roleName}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut}
            className="rounded p-1.5 text-warm-grey transition-colors hover:bg-parchment hover:text-ink disabled:opacity-50"
            aria-label="Sign out"
            title="Sign out"
          >
            <Icon name="logout" size={15} />
          </button>
        </div>
        <Link href="/app/settings" className="mt-1 block truncate px-1 text-[10px] text-warm-grey hover:text-ink">
          {user.email}
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-parchment-light lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen border-r border-sand bg-paper lg:block">{sidebar}</aside>

      {open ? (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button type="button" className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} aria-label="Close navigation" />
          <div className="absolute inset-y-0 left-0 w-[272px] border-r border-sand bg-paper shadow-lift">{sidebar}</div>
        </div>
      ) : null}

      <div className="min-w-0">
        <header className="sticky top-0 z-40 border-b border-sand bg-parchment-light/95 backdrop-blur">
          <div className="flex h-[60px] items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              className="btn btn-ghost btn-sm -ml-2 lg:hidden"
              onClick={() => setOpen(true)}
              aria-label="Open navigation"
            >
              <Icon name="menu" size={19} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[10px] uppercase tracking-[0.14em] text-warm-grey">EvideX workspace</p>
              <p className="truncate font-serif text-[15px] leading-tight text-ink">{active?.label ?? "Workspace"}</p>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/app/verify" className="btn btn-outline btn-sm hidden sm:inline-flex">
                <Icon name="verify" size={14} />
                New verification
              </Link>
              <details className="group relative">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded border border-sand bg-paper px-2 py-1.5 text-[11px] text-ink-deep transition-colors hover:border-gold/50 [&::-webkit-details-marker]:hidden">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-parchment text-[10px] font-medium">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden max-w-[120px] truncate sm:block">{user.name}</span>
                  <Icon name="chevronDown" size={12} className="text-warm-grey" />
                </summary>
                <div className="absolute right-0 mt-1 w-60 rounded border border-sand bg-paper p-1.5 shadow-lift">
                  <div className="border-b border-sand px-2.5 pb-2 pt-1">
                    <p className="truncate text-[12px] text-ink">{user.name}</p>
                    <p className="truncate text-[10.5px] text-warm-grey">{user.email}</p>
                    <span className={cx("mt-1.5 inline-flex", roleTone(user.roleKey))}>
                      <Badge tone={user.roleKey === "super_admin" ? "gold" : "neutral"}>{user.roleName}</Badge>
                    </span>
                  </div>
                  <Link href="/app/settings" className="mt-1 flex items-center gap-2 rounded px-2.5 py-2 text-[12px] hover:bg-parchment">
                    <Icon name="settings" size={14} /> Profile & settings
                  </Link>
                  {isAdmin ? (
                    <Link href="/admin" className="flex items-center gap-2 rounded px-2.5 py-2 text-[12px] hover:bg-parchment">
                      <Icon name="admin" size={14} /> Administrator console
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    onClick={signOut}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-[12px] text-crimson hover:bg-crimson-muted/60"
                  >
                    <Icon name="logout" size={14} /> Sign out
                  </button>
                </div>
              </details>
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

export function EmailVerificationBanner({ emailVerified }: { emailVerified: boolean }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | undefined>();
  const [dismissed, setDismissed] = useState(false);

  if (emailVerified || dismissed) return null;

  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded border border-gold/30 bg-[#F7EFDE] px-4 py-3">
      <Icon name="mail" size={16} className="shrink-0 text-[#7A5A20]" />
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-medium text-ink">Your email address is not verified yet.</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-deep/70">
          {state === "sent" ? message : "Verification does not block workspace access, but it secures password recovery."}
        </p>
        {state === "sent" && previewUrl ? (
          <a href={previewUrl} className="mt-1 inline-flex text-[11px] text-ink underline decoration-gold underline-offset-4">
            Open verification link (development mail mode)
          </a>
        ) : null}
        {state === "error" ? <p className="mt-0.5 text-[11px] text-crimson">{message}</p> : null}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={state === "sending" || state === "sent"}
          onClick={async () => {
            setState("sending");
            try {
              const result = await api<{ note: string; previewUrl?: string }>("/api/auth/resend-verification", { method: "POST" });
              setPreviewUrl(result.previewUrl);
              setMessage(result.note);
              setState("sent");
            } catch (error) {
              setMessage(error instanceof Error ? error.message : "Could not send the verification email.");
              setState("error");
            }
          }}
        >
          {state === "sending" ? "Sending…" : state === "sent" ? "Sent" : "Resend email"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDismissed(true)} aria-label="Dismiss">
          <Icon name="close" size={13} />
        </button>
      </div>
    </div>
  );
}
