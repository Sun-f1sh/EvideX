import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { RegisterForm } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage() {
  const user = await getSessionUser();
  if (user) redirect("/app/dashboard");
  if ((process.env.REGISTRATION_ENABLED ?? "1") === "0") {
    return (
      <div>
        <h1 className="font-serif text-[28px] text-ink">Registration is closed</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-warm-grey">
          This deployment provisions accounts through an administrator. Contact your organisation lead for access.
        </p>
      </div>
    );
  }
  return <RegisterForm />;
}
