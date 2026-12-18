const IPV4_OR_IPV6_HOST_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$|^\[.*\]$/;

/**
 * Extracts a normalized root/subdomain hostname suitable for live favicon lookup
 * while the user types into a product URL input. Returns null for empty,
 * incomplete, single-word, or raw IP inputs.
 */
export function extractDomainPreview(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    if (!/^https?:\/\//i.test(candidate)) {
      return null;
    }
  } else {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === "localhost" || IPV4_OR_IPV6_HOST_REGEX.test(host)) {
      return null;
    }
    const labels = host.split(".").filter(Boolean);
    if (labels.length < 2) {
      return null;
    }
    const tld = labels[labels.length - 1];
    if (tld.length < 2 || !/^[a-z0-9-]+$/i.test(tld)) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}
