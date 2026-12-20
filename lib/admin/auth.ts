export function parseAdminEmails(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
}

export function isAdminEmail(
  email?: string | null,
  rawEnv: string | null | undefined = process.env.ADMIN_EMAILS
): boolean {
  if (!rawEnv) return false;
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return false;
  return parseAdminEmails(rawEnv).includes(normalized);
}

export type AdminAuthResult =
  | {
      ok: true;
      user: {
        id: string;
        email: string;
        displayName: string | null;
        onboardingCompleted: boolean;
      };
    }
  | { ok: false; status: 401 | 403 };

export async function requireAdminContext(): Promise<AdminAuthResult> {
  const { getCurrentUserContext } = await import("@/lib/auth/plan");
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return { ok: false, status: 401 };
  }
  if (!isAdminEmail(ctx.user.email)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, user: ctx.user };
}
