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
