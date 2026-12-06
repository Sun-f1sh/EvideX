"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/primitives";
import { api } from "@/lib/client";

const NAV: Array<{ href: string; label: string; icon: IconName; permission: string }> = [
  { href: "/admin", label: "Overview", icon: "dashboard", permission: "users.read" },
  { href: "/admin/users", label: "Users", icon: "users", permission: "users.read" },
  { href: "/admin/medicines", label: "Medicine records", icon: "database", permission: "medicines.write" },
  { href: "/admin/alerts", label: "Alert management", icon: "alerts", permission: "alerts.write" },
  { href: "/admin/sources", label: "Data sources", icon: "sources", permission: "sources.read" },
  { href: "/admin/config", label: "Configuration", icon: "settings", permission: "config.read" },
  { href: "/admin/audit", label: "Audit log", icon: "file", permission: "audit.read" },
];

export function AdminShell({
  user,
  permissions,
  children,
}: {
  user: { name: string; email: string; roleName: string; roleKey: string };
  permissions: string[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((item) => permissions.includes(item.permission));
  const active = items.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  useEffect(() => setOpen(false), [pathname]);

  const signOut = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      // Cookie is httpOnly; UI still navigates away.
    }
    router.push("/");
    router.refresh();
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-ink text-paper">
      <div className="flex h-[60px] items-center gap-2.5 border-b border-paper/10 px-4">
        <span className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-sm border border-gold/60 bg-paper text-ink">
          <span className="font-serif text-[15px] leading-none">E</span>
        </span>
        <div className="leading-none">
          <p className="font-serif text-[16px]">EvideX</p>
          <p className="mt-[3px] text-[8px] uppercase tracking-[0.18em] text-paper/40">Administration</p>
        </div>
      </div>
      <nav className="scrollbar-thin flex-1 overflow-y-auto px-2 py-3" aria-label="Administration">
        <ul className="space-y-0.5">
          {items.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`flex items-center gap-2.5 rounded px-3 py-[9px] text-[12.5px] transition-colors ${
                  pathname === item.href || pathname.startsWith(`${item.href}/`)
                    ? "bg-paper/10 text-paper"
                    : "text-paper/65 hover:bg-paper/5 hover:text-paper"
                }`}
              >
                <Icon name={item.icon} size={15} className="opacity-80" />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t border-paper/10 pt-3">
          <Link href="/app/dashboard" className="flex items-center gap-2.5 rounded px-3 py-[9px] text-[12.5px] text-paper/65 transition-colors hover:bg-paper/5 hover:text-paper">
            <Icon name="arrowRight" size={15} className="rotate-180 opacity-80" />
            Back to workspace
          </Link>
        </div>
      </nav>
      <div className="border-t border-paper/10 p-3">
        <p className="truncate text-[12px] text-paper">{user.name}</p>
        <p className="truncate text-[10px] text-paper/40">{user.email}</p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <Badge tone={user.roleKey === "super_admin" ? "gold" : "neutral"} className="border-paper/20 bg-paper/10 text-paper">
            {user.roleName}
          </Badge>
          <button type="button" onClick={signOut} className="rounded p-1.5 text-paper/50 transition-colors hover:bg-paper/10 hover:text-paper" aria-label="Sign out">
            <Icon name="logout" size={15} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-parchment-light lg:grid lg:grid-cols-[236px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen lg:block">{sidebar}</aside>
      {open ? (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button type="button" className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} aria-label="Close navigation" />
          <div className="absolute inset-y-0 left-0 w-[268px]">{sidebar}</div>
        </div>
      ) : null}
      <div className="min-w-0">
        <header className="sticky top-0 z-40 border-b border-sand bg-paper">
          <div className="flex h-[56px] items-center gap-3 px-4 sm:px-6">
            <button type="button" className="btn btn-ghost btn-sm -ml-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
              <Icon name="menu" size={19} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[9px] uppercase tracking-[0.16em] text-warm-grey">Administrator console</p>
              <p className="truncate font-serif text-[15px] leading-tight text-ink">{active?.label ?? "Administration"}</p>
            </div>
            <span className="hidden text-[10px] text-warm-grey sm:block">Every action below is server-authorised and audited</span>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
