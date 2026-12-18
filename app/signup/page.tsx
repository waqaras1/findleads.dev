import { redirect } from "next/navigation";
import { LoginView } from "@/components/auth/LoginView";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { buildAuthRedirectTarget } from "@/lib/auth/redirect";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; scanId?: string; error?: string }>;
}) {
  const params = await searchParams;
  const { nextPath, scanId } = buildAuthRedirectTarget(
    params.next,
    params.scanId
  );

  const ctx = await getCurrentUserContext();
  if (ctx.user) {
    redirect(nextPath);
  }

  const initialError =
    typeof params.error === "string" && params.error.trim()
      ? params.error.trim().slice(0, 220)
      : null;

  return (
    <LoginView
      nextPath={nextPath}
      initialMode="signup"
      scanId={scanId}
      initialError={initialError}
    />
  );
}
