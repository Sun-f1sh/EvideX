import type { Metadata } from "next";
import { VerifyEmailClient } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Verify email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const params = await searchParams;
  return <VerifyEmailClient token={params.token} />;
}
