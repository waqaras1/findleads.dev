import { createHmac } from "node:crypto";

const PLACEHOLDER_VALUES = new Set(["", "xx", "t1", "unknown", "n/a", "na"]);

function cleanGeoValue(value?: string | null): string | null {
  if (!value) return null;
  const decoded = safeDecodeHeader(value);
  if (!decoded) return null;
  const trimmed = decoded.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  if (PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) return null;
  return trimmed.slice(0, 120);
}

export function safeDecodeHeader(value?: string | null): string | null {
  if (value === null || value === undefined) return null;
  const raw = String(value);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    try {
      return decodeURIComponent(raw.replace(/%(?![0-9A-Fa-f]{2})/g, "%25"));
    } catch {
      return raw;
    }
  }
}

export interface GeoInfo {
  country: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
}

export function extractGeoFromHeaders(headers: Headers): GeoInfo {
  const country =
    cleanGeoValue(headers.get("x-vercel-ip-country")) ??
    cleanGeoValue(headers.get("cf-ipcountry"));
  const region =
    cleanGeoValue(headers.get("x-vercel-ip-country-region")) ??
    cleanGeoValue(headers.get("cf-region")) ??
    cleanGeoValue(headers.get("cf-region-code"));
  const city =
    cleanGeoValue(headers.get("x-vercel-ip-city")) ??
    cleanGeoValue(headers.get("cf-ipcity"));
  const timezone =
    cleanGeoValue(headers.get("x-vercel-ip-timezone")) ??
    cleanGeoValue(headers.get("cf-timezone"));

  return {
    country: country ? country.toUpperCase().slice(0, 2) : null,
    region,
    city,
    timezone,
  };
}

export type DeviceType = "desktop" | "mobile" | "tablet";

export interface ParsedUserAgent {
  deviceType: DeviceType;
  os: string;
  browser: string;
}

export function parseUserAgent(ua?: string | null): ParsedUserAgent {
  const agent = (ua ?? "").trim();
  if (!agent) {
    return { deviceType: "desktop", os: "Unknown", browser: "Unknown" };
  }

  const isIpad = /iPad/i.test(agent);
  const isTablet =
    isIpad ||
    (/Android/i.test(agent) && !/Mobile/i.test(agent)) ||
    /Tablet/i.test(agent);
  const isMobile =
    !isTablet &&
    (/iPhone|iPod/i.test(agent) ||
      (/Android/i.test(agent) && /Mobile/i.test(agent)) ||
      /Windows Phone|Mobile Safari/i.test(agent) ||
      /Mobi/i.test(agent));

  const deviceType: DeviceType = isTablet
    ? "tablet"
    : isMobile
      ? "mobile"
      : "desktop";

  let os = "Unknown";
  if (/iPhone|iPad|iPod/i.test(agent)) {
    os = "iOS";
  } else if (/Android/i.test(agent)) {
    os = "Android";
  } else if (/CrOS/i.test(agent)) {
    os = "ChromeOS";
  } else if (/Windows NT/i.test(agent)) {
    os = "Windows";
  } else if (/Mac OS X|Macintosh/i.test(agent)) {
    os = "macOS";
  } else if (/Linux/i.test(agent)) {
    os = "Linux";
  }

  let browser = "Unknown";
  if (/Edg\//i.test(agent)) {
    browser = "Edge";
  } else if (/OPR\/|Opera/i.test(agent)) {
    browser = "Opera";
  } else if (/Firefox\/|FxiOS\//i.test(agent)) {
    browser = "Firefox";
  } else if (/CriOS\//i.test(agent)) {
    browser = "Chrome";
  } else if (/Chrome\//i.test(agent)) {
    browser = "Chrome";
  } else if (/Safari\//i.test(agent)) {
    browser = "Safari";
  }

  return { deviceType, os, browser };
}

const BOT_PATTERNS = [
  /bot\b/i,
  /crawler/i,
  /spider/i,
  /headlesschrome/i,
  /lighthouse/i,
  /vercel-screenshot/i,
  /facebookexternalhit/i,
  /slackbot/i,
  /twitterbot/i,
  /whatsapp/i,
  /curl\//i,
  /python-requests/i,
];

export function isBotUserAgent(ua?: string | null): boolean {
  const agent = (ua ?? "").trim();
  if (!agent) return true;
  return BOT_PATTERNS.some((pattern) => pattern.test(agent));
}

export function normalizeReferrer(
  rawReferrer?: string | null,
  currentHost?: string | null
): { referrer: string | null; referrerHost: string | null } {
  const raw = (rawReferrer ?? "").trim();
  if (!raw) return { referrer: null, referrerHost: null };

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { referrer: null, referrerHost: null };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { referrer: null, referrerHost: null };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const selfHost = (currentHost ?? "").trim().toLowerCase().replace(/^www\./, "");
  if (selfHost && host === selfHost) {
    return { referrer: null, referrerHost: null };
  }

  const normalizedUrl = `${parsed.origin}${parsed.pathname}${parsed.search}`.slice(
    0,
    500
  );
  return {
    referrer: normalizedUrl,
    referrerHost: host.slice(0, 200) || null,
  };
}

const IGNORED_PATH_PREFIXES = ["/admin", "/status", "/api/", "/_next/"];

export function normalizeTrackedPath(rawPath?: string | null): string | null {
  const raw = (rawPath ?? "").trim();
  if (!raw) return null;
  let path = raw;
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      return null;
    }
  }
  path = path.split(/[?#]/)[0] ?? "";
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1 && path.endsWith("/")) {
    path = path.replace(/\/+$/, "");
  }
  if (!path) path = "/";
  const lower = path.toLowerCase();
  for (const prefix of IGNORED_PATH_PREFIXES) {
    if (lower === prefix || lower.startsWith(prefix)) {
      return null;
    }
  }
  return path.slice(0, 200);
}

export function clampDurationMs(ms: unknown): number {
  const value = typeof ms === "number" ? ms : Number(ms);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(14_400_000, Math.floor(value));
}

export function clampScrollPct(pct: unknown): number {
  const value = typeof pct === "number" ? pct : Number(pct);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(100, Math.floor(value));
}

export function hashVisitorIdentity(
  ip: string,
  ua: string,
  secret: string
): string {
  return createHmac("sha256", secret || "findleads-fallback")
    .update(`${(ip ?? "").trim()}|${(ua ?? "").trim()}`)
    .digest("hex")
    .slice(0, 32);
}

export function formatDurationShort(ms: number): string {
  const safe = clampDurationMs(ms);
  const totalSeconds = Math.round(safe / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (totalMinutes < 60) return `${totalMinutes}m ${String(seconds).padStart(2, "0")}s`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}
