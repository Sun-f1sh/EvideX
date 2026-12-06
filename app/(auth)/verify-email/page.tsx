import type { Metadata } from "next";
import { VerifyEmailClient } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Verify email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string; token_hash?: string; code?: string }> }) {
  const params = await searchParams;
  const token = params.token ?? params.token_hash ?? params.code;
  return <VerifyEmailClient token={token} />;
}
