import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { ROLE_PERMISSIONS } from "@/lib/permissions";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!["admin", "super_admin"].includes(user.roleKey)) {
    redirect("/app/dashboard");
  }

  const permissions = (ROLE_PERMISSIONS[user.roleKey as keyof typeof ROLE_PERMISSIONS] ?? []) as string[];

  return (
    <AdminShell
      user={{ name: user.name, email: user.email, roleName: user.roleName, roleKey: user.roleKey }}
      permissions={permissions}
    >
      {children}
    </AdminShell>
  );
}
