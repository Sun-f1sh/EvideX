import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getConfig } from "@/lib/db";
import { AppShell, EmailVerificationBanner, type ShellUser } from "@/components/app/AppShell";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const settings = await getConfig<{ maintenanceMode: boolean; maintenanceMessage: string }>("system.settings", {
    maintenanceMode: false,
    maintenanceMessage: "",
  });

  if (settings.maintenanceMode && user.roleKey !== "super_admin") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-parchment-light px-6">
        <div className="max-w-md rounded border border-sand bg-paper p-8 text-center">
          <p className="eyebrow">Maintenance</p>
          <h1 className="mt-3 font-serif text-2xl text-ink">EvideX is temporarily in maintenance mode</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-warm-grey">
            {settings.maintenanceMessage || "Write operations are paused while an administrator completes maintenance. Sign-in and existing records are unaffected until then."}
          </p>
          <a href="/api/health" className="btn btn-outline btn-sm mt-5">
            Check service health
          </a>
        </div>
      </div>
    );
  }

  const shellUser: ShellUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    roleKey: user.roleKey,
    roleName: user.roleName,
    organisation: user.organisation,
    emailVerified: user.emailVerified,
  };

  return (
    <AppShell user={shellUser}>
      <EmailVerificationBanner emailVerified={user.emailVerified} />
      {children}
    </AppShell>
  );
}
