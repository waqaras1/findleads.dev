export function sanitizeNextPath(
  rawNext: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!rawNext || typeof rawNext !== "string") {
    return fallback;
  }

  const trimmed = rawNext.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/[\r\n\0]/.test(trimmed)) return fallback;

  const beforeQuery = trimmed.split(/[?#]/)[0] ?? "";
  if (beforeQuery.includes(":")) return fallback;

  return trimmed;
}

export const sanitizeRedirectPath = sanitizeNextPath;

export function buildAuthRedirectTarget(
  rawNext: string | null | undefined,
  rawScanId: string | null | undefined,
  rawIntent?: "upgrade" | null
): { nextPath: string; scanId: string | null } {
  const safeNext = sanitizeNextPath(rawNext, "/dashboard");
  const scanId =
    typeof rawScanId === "string" && rawScanId.trim()
      ? rawScanId.trim().slice(0, 128)
      : null;

  if (safeNext !== "/dashboard") {
    return { nextPath: safeNext, scanId };
  }

  const params = new URLSearchParams();
  if (scanId) {
    params.set("scanId", scanId);
  }
  if (rawIntent === "upgrade") {
    params.set("upgrade", "1");
  }

  const query = params.toString();
  return {
    nextPath: query ? `/dashboard?${query}` : "/dashboard",
    scanId,
  };
}
