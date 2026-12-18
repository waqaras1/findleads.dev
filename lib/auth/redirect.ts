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

export function buildAuthRedirectTarget(
  rawNext: string | null | undefined,
  rawScanId: string | null | undefined
): { nextPath: string; scanId: string | null } {
  const safeNext = sanitizeNextPath(rawNext, "/dashboard");
  const scanId =
    typeof rawScanId === "string" && rawScanId.trim()
      ? rawScanId.trim().slice(0, 128)
      : null;

  const nextPath =
    scanId && safeNext === "/dashboard"
      ? `/dashboard?scanId=${encodeURIComponent(scanId)}`
      : safeNext;

  return { nextPath, scanId };
}
