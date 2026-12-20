import type { Metadata } from "next";
import { cookies } from "next/headers";
import { STATUS_COOKIE_NAME, verifyStatusSessionToken } from "@/lib/status/auth";
import { StatusPageClient } from "@/components/status/StatusPageClient";

export const metadata: Metadata = {
  title: "System Status — FindLeads.dev",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const cookieStore = await cookies();
  const initiallyAuthenticated = verifyStatusSessionToken(
    cookieStore.get(STATUS_COOKIE_NAME)?.value
  );
  return <StatusPageClient initiallyAuthenticated={initiallyAuthenticated} />;
}
