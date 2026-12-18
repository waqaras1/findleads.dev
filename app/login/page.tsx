import { redirect } from "next/navigation";
import { LoginView } from "@/components/auth/LoginView";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { sanitizeNextPath } from "@/lib/auth/redirect";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next, "/dashboard");

  const ctx = await getCurrentUserContext();
  if (ctx.user) {
    redirect(nextPath);
  }

  return <LoginView nextPath={nextPath} />;
}
