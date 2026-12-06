import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { SettingsClient } from "@/components/app/SettingsClient";

export const metadata: Metadata = { title: "Profile & Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const counts = await one<{ verifications: number; scans: number }>(
    `SELECT (SELECT COUNT(*) FROM verification_requests WHERE user_id = ?) AS verifications,
            (SELECT COUNT(*) FROM ocr_scans WHERE user_id = ?) AS scans`,
    user.id,
    user.id
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Profile and settings</p>
        <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Account and preferences</h1>
        <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
          Manage your identity, password and stored data. Role changes are performed by an administrator and recorded in the
          audit log.
        </p>
      </div>

      <SettingsClient
        user={{
          id: user.id,
          name: user.name,
          email: user.email,
          organisation: user.organisation,
          roleName: user.roleName,
          emailVerified: user.emailVerified,
          createdAt: user.createdAt,
          lastLoginAt: user.lastLoginAt,
        }}
        historyCount={Number(counts?.verifications ?? 0)}
        scanCount={Number(counts?.scans ?? 0)}
      />
    </div>
  );
}
