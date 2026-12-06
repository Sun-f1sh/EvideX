import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { AdminAlertsClient } from "@/components/admin/AdminAlertsClient";

export const metadata: Metadata = { title: "Alert management" };
export const dynamic = "force-dynamic";

export default async function AdminAlertsPage() {
  const user = await getSessionUser();
  const canPublish = user ? can(user.roleKey, "alerts.publish") : false;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Regulatory intelligence</p>
        <h1 className="mt-1.5 font-serif text-[26px] leading-tight text-ink">Alert management</h1>
        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
          Review records ingested from official interfaces, document operator-entered notices and control publication. Draft
          records are excluded from verification until published.
        </p>
      </div>
      <AdminAlertsClient canPublish={canPublish} />
    </div>
  );
}
