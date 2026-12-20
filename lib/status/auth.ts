import crypto from "node:crypto";

export const STATUS_COOKIE_NAME = "fl_status_session";
export const STATUS_SESSION_TTL_SEC = 12 * 60 * 60;
export const STATUS_MAX_FAILED_ATTEMPTS = 5;
export const STATUS_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const STATUS_DEFAULT_PIN = "1251";

interface FailedAttemptState {
  count: number;
  windowStart: number;
  lockedUntil: number;
}

const globalForStatus = globalThis as typeof globalThis & {
  __flStatusAttempts?: Map<string, FailedAttemptState>;
};

function getAttemptMap(): Map<string, FailedAttemptState> {
  if (!globalForStatus.__flStatusAttempts) {
    globalForStatus.__flStatusAttempts = new Map();
  }
  return globalForStatus.__flStatusAttempts;
}

function getServerSecret(): string {
  return (
    process.env.STATUS_PAGE_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.STRIPE_SECRET_KEY?.trim() ||
    "findleads-status-local-secret"
  );
}

function getConfiguredPin(): string {
  return process.env.STATUS_PAGE_PIN?.trim() || STATUS_DEFAULT_PIN;
}

export function verifyStatusPin(input: string): boolean {
  const expected = getConfiguredPin();
  const provided = (input ?? "").trim();
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function signStatusPayload(payload: string): string {
  return crypto
    .createHmac("sha256", getServerSecret())
    .update(payload)
    .digest("base64url");
}

export function createStatusSessionToken(nowMs = Date.now()): string {
  const expiresAt = Math.floor(nowMs / 1000) + STATUS_SESSION_TTL_SEC;
  const payload = `status.${expiresAt}`;
  const signature = signStatusPayload(payload);
  return `${payload}.${signature}`;
}

export function verifyStatusSessionToken(
  token: string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!token) return false;
  const parts = token.trim().split(".");
  if (parts.length !== 3) return false;
  const [prefix, expRaw, signature] = parts;
  if (prefix !== "status") return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp)) return false;
  if (exp <= Math.floor(nowMs / 1000)) return false;
  const expected = signStatusPayload(`${prefix}.${expRaw}`);
  const providedBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function checkStatusRateLimit(
  ip: string,
  nowMs = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  const attempts = getAttemptMap();
  const key = ip || "unknown";
  const state = attempts.get(key);
  if (!state) return { allowed: true, retryAfterSec: 0 };
  if (state.lockedUntil > nowMs) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((state.lockedUntil - nowMs) / 1000)),
    };
  }
  if (nowMs - state.windowStart > STATUS_LOCKOUT_WINDOW_MS) {
    attempts.delete(key);
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordStatusAuthFailure(
  ip: string,
  nowMs = Date.now()
): { locked: boolean; retryAfterSec: number; remaining: number } {
  const attempts = getAttemptMap();
  const key = ip || "unknown";
  const existing = attempts.get(key);
  const state: FailedAttemptState =
    existing && nowMs - existing.windowStart <= STATUS_LOCKOUT_WINDOW_MS
      ? existing
      : { count: 0, windowStart: nowMs, lockedUntil: 0 };
  state.count += 1;
  if (state.count >= STATUS_MAX_FAILED_ATTEMPTS) {
    state.lockedUntil = nowMs + STATUS_LOCKOUT_WINDOW_MS;
    state.windowStart = nowMs;
  }
  attempts.set(key, state);
  return {
    locked: state.lockedUntil > nowMs,
    retryAfterSec:
      state.lockedUntil > nowMs
        ? Math.max(1, Math.ceil((state.lockedUntil - nowMs) / 1000))
        : 0,
    remaining: Math.max(0, STATUS_MAX_FAILED_ATTEMPTS - state.count),
  };
}

export function clearStatusAuthFailures(ip: string): void {
  getAttemptMap().delete(ip || "unknown");
}

export function resetStatusAuthStateForTests(): void {
  getAttemptMap().clear();
}

export function getClientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
