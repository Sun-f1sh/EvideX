import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { AdminSourcesClient } from "@/components/admin/AdminSourcesClient";

export const metadata: Metadata = { title: "Data sources" };
export const dynamic = "force-dynamic";

export default async function AdminSourcesPage() {
  const user = await getSessionUser();
  const canManage = user ? can(user.roleKey, "sources.manage") : false;
  const canSync = user ? can(user.roleKey, "sources.sync") : false;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Ingestion</p>
        <h1 className="mt-1.5 font-serif text-[26px] leading-tight text-ink">Data sources and synchronisation</h1>
        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
          Connection tests and synchronisations run on the server and record their outcome. Authorities without a documented
          machine-readable interface are kept disabled and labelled, never simulated.
        </p>
      </div>
      <AdminSourcesClient canManage={canManage} canSync={canSync} />
    </div>
  );
}
