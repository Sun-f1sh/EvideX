import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { AdminConfigClient } from "@/components/admin/AdminConfigClient";

export const metadata: Metadata = { title: "Configuration" };
export const dynamic = "force-dynamic";

export default async function AdminConfigPage() {
  const user = await getSessionUser();
  const canManage = user ? can(user.roleKey, "config.manage") : false;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">System configuration</p>
        <h1 className="mt-1.5 font-serif text-[26px] leading-tight text-ink">Platform configuration</h1>
        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
          Verification thresholds, OCR limits, retention, export text and maintenance controls. Every change is validated on the
          server and audited.
        </p>
      </div>
      <AdminConfigClient canManage={canManage} />
    </div>
  );
}
