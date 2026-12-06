import type { Metadata } from "next";
import { ResetForm } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; token_hash?: string; code?: string }> }) {
  const params = await searchParams;
  const token = params.token ?? params.token_hash ?? params.code;
  return <ResetForm token={token} />;
}
