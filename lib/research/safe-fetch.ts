import { lookup } from "node:dns/promises";
import net from "node:net";

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

const DEFAULT_TIMEOUT_MS = 7_500;
const DEFAULT_MAX_BYTES = 384 * 1024;
const MAX_REDIRECTS = 5;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let acc = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    acc = (acc << 8) | n;
  }
  return acc >>> 0;
}

function inCidr4(ipInt: number, base: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(base);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function isBlockedIpv4(ip: string): boolean {
  const ipInt = ipv4ToInt(ip);
  if (ipInt === null) return true;

  return (
    inCidr4(ipInt, "0.0.0.0", 8) ||
    inCidr4(ipInt, "10.0.0.0", 8) ||
    inCidr4(ipInt, "100.64.0.0", 10) ||
    inCidr4(ipInt, "127.0.0.0", 8) ||
    inCidr4(ipInt, "169.254.0.0", 16) ||
    inCidr4(ipInt, "172.16.0.0", 12) ||
    inCidr4(ipInt, "192.0.0.0", 24) ||
    inCidr4(ipInt, "192.0.2.0", 24) ||
    inCidr4(ipInt, "192.168.0.0", 16) ||
    inCidr4(ipInt, "198.18.0.0", 15) ||
    inCidr4(ipInt, "198.51.100.0", 24) ||
    inCidr4(ipInt, "203.0.113.0", 24) ||
    inCidr4(ipInt, "224.0.0.0", 4) ||
    inCidr4(ipInt, "240.0.0.0", 4)
  );
}

function parseIpv6Hextets(raw: string): number[] | null {
  const ip = raw.split("%")[0].toLowerCase();
  const doubleColonParts = ip.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const v4 = ipv4ToInt(token);
        if (v4 === null) return null;
        out.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(parseInt(token, 16));
      }
    }
    return out;
  };

  const head = parseSide(doubleColonParts[0]);
  if (!head) return null;

  if (doubleColonParts.length === 1) {
    return head.length === 8 ? head : null;
  }

  const tail = parseSide(doubleColonParts[1]);
  if (!tail) return null;

  const missing = 8 - (head.length + tail.length);
  if (missing < 1) return null;

  return [...head, ...Array<number>(missing).fill(0), ...tail];
}

function hextetsToIpv4(h6: number, h7: number): string {
  return `${(h6 >>> 8) & 0xff}.${h6 & 0xff}.${(h7 >>> 8) & 0xff}.${h7 & 0xff}`;
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "");
  const family = net.isIP(ip);

  if (family === 4) {
    return isBlockedIpv4(ip);
  }

  if (family === 6) {
    const hextets = parseIpv6Hextets(ip);
    if (!hextets) return true;

    const isAllZeroPrefix =
      hextets[0] === 0 &&
      hextets[1] === 0 &&
      hextets[2] === 0 &&
      hextets[3] === 0 &&
      hextets[4] === 0;

    if (
      isAllZeroPrefix &&
      hextets[5] === 0 &&
      hextets[6] === 0 &&
      (hextets[7] === 0 || hextets[7] === 1)
    ) {
      return true;
    }

    if (isAllZeroPrefix && (hextets[5] === 0xffff || hextets[5] === 0)) {
      return isBlockedIpv4(hextetsToIpv4(hextets[6], hextets[7]));
    }

    if (
      hextets[0] === 0x0064 &&
      hextets[1] === 0xff9b &&
      hextets[2] === 0 &&
      hextets[3] === 0 &&
      hextets[4] === 0 &&
      hextets[5] === 0
    ) {
      return isBlockedIpv4(hextetsToIpv4(hextets[6], hextets[7]));
    }

    if ((hextets[0] & 0xfe00) === 0xfc00) return true;
    if ((hextets[0] & 0xffc0) === 0xfe80) return true;
    if ((hextets[0] & 0xffc0) === 0xfec0) return true;
    if ((hextets[0] & 0xff00) === 0xff00) return true;
    if (hextets[0] === 0x2001 && hextets[1] === 0x0db8) return true;

    return false;
  }

  return true;
}

export function validatePublicUrlSyntax(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new UnsafeUrlError("Invalid URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UnsafeUrlError(`Blocked URL protocol: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError("URLs with embedded credentials are not allowed.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new UnsafeUrlError(`Blocked host: ${host || "(empty)"}`);
  }

  return parsed;
}

async function assertPublicHost(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw new UnsafeUrlError(`Blocked private or reserved IP: ${host}`);
    }
    return;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UnsafeUrlError(`Could not resolve hostname: ${host}`);
  }

  if (records.length === 0) {
    throw new UnsafeUrlError(`No DNS records found for hostname: ${host}`);
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new UnsafeUrlError(
        `Hostname ${host} resolved to blocked IP ${record.address}`
      );
    }
  }
}

export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

export type SafeFetchResult = {
  url: string;
  status: number;
  headers: Headers;
  bodyText: string;
  byteLength: number;
};

async function readBoundedBody(
  res: Response,
  maxBytes: number
): Promise<{ text: string; byteLength: number }> {
  if (!res.body) {
    return { text: "", byteLength: 0 };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }

  await reader.cancel().catch(() => {});

  const clampedSize = Math.min(size, maxBytes);
  const merged = new Uint8Array(clampedSize);
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= clampedSize) break;
    const slice = chunk.subarray(0, Math.min(chunk.length, clampedSize - offset));
    merged.set(slice, offset);
    offset += slice.length;
  }

  return {
    text: new TextDecoder("utf-8", { fatal: false }).decode(merged),
    byteLength: offset,
  };
}

export async function safeFetchPublicUrl(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new DOMException("Aborted", "AbortError");
    }
    options.signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    let currentUrl = validatePublicUrlSyntax(rawUrl);

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublicHost(currentUrl);

      const res = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        cache: "no-store",
        headers: options.headers,
      });

      if (REDIRECT_STATUSES.has(res.status)) {
        await res.body?.cancel().catch(() => {});
        const location = res.headers.get("location");
        if (!location) {
          throw new UnsafeUrlError(
            `Redirect (${res.status}) missing Location header`
          );
        }
        if (hop === MAX_REDIRECTS) {
          throw new UnsafeUrlError("Too many redirects");
        }
        const resolved = new URL(location, currentUrl).toString();
        currentUrl = validatePublicUrlSyntax(resolved);
        continue;
      }

      const { text, byteLength } = await readBoundedBody(res, maxBytes);
      return {
        url: currentUrl.toString(),
        status: res.status,
        headers: res.headers,
        bodyText: text,
        byteLength,
      };
    }

    throw new UnsafeUrlError("Too many redirects");
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }
}
