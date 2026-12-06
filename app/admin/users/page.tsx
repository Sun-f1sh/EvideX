import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { ROLE_DEFINITIONS } from "@/lib/permissions";
import { AdminUsersClient } from "@/components/admin/AdminUsersClient";
import { Card } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "User management" };
export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const user = await getSessionUser();
  if (!user || !["admin", "super_admin"].includes(user.roleKey)) redirect("/app/dashboard");

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Identity</p>
        <h1 className="mt-1.5 font-serif text-[26px] leading-tight text-ink">User management</h1>
        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
          Search the directory, review account activity and adjust roles within your rank. Every change is written to the
          append-only audit log.
        </p>
      </div>

      <Card className="p-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Role ladder</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {ROLE_DEFINITIONS.map((role) => (
            <div key={role.key} className="rounded border border-sand bg-parchment-light px-3 py-2">
              <p className="text-[11.5px] font-medium text-ink">{role.name}</p>
              <p className="tnum text-[9.5px] text-warm-grey">rank {role.rank}</p>
              <p className="mt-1 text-[10px] leading-snug text-warm-grey">{role.description}</p>
            </div>
          ))}
        </div>
      </Card>

      <AdminUsersClient actorRole={user.roleKey} />
    </div>
  );
}
