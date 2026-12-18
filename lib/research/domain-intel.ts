const IANA_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";
const RDAP_TIMEOUT_MS = 3_200;

export interface DomainRdapInfo {
  domain: string;
  registeredAt: string;
  updatedAt: string | null;
  expiresAt: string | null;
  ageYears: number;
  rdapUrl: string;
}

let bootstrapCache: Map<string, string> | null = null;
const rdapDomainCache = new Map<string, DomainRdapInfo | null>();

async function getBootstrap(): Promise<Map<string, string>> {
  if (bootstrapCache) return bootstrapCache;

  const res = await fetch(IANA_BOOTSTRAP_URL, {
    signal: AbortSignal.timeout(4_000),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`IANA bootstrap ${res.status}`);

  const data = (await res.json()) as {
    services: Array<[string[], string[]]>;
  };

  const map = new Map<string, string>();
  for (const [tlds, servers] of data.services) {
    const server = servers[0];
    if (!server) continue;
    for (const tld of tlds) {
      map.set(tld.toLowerCase().replace(/^\./, ""), server);
    }
  }

  bootstrapCache = map;
  return map;
}

function findRdapServer(
  hostname: string,
  bootstrap: Map<string, string>
): string | null {
  const parts = hostname.toLowerCase().split(".");
  for (const len of [2, 1]) {
    if (parts.length > len) {
      const suffix = parts.slice(-len).join(".");
      const server = bootstrap.get(suffix);
      if (server) return server;
    }
  }
  return null;
}

function yearsSince(isoDate: string): number {
  const then = new Date(isoDate).getTime();
  return Math.max(0, Math.floor((Date.now() - then) / (1000 * 60 * 60 * 24 * 365.25)));
}

export async function lookupDomainRdap(
  domainOrUrl: string
): Promise<DomainRdapInfo | null> {
  let hostname = "";
  try {
    const candidate = /^https?:\/\//i.test(domainOrUrl)
      ? domainOrUrl
      : `https://${domainOrUrl}`;
    hostname = new URL(candidate).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }

  if (!hostname || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return null;
  if (rdapDomainCache.has(hostname)) {
    return rdapDomainCache.get(hostname) ?? null;
  }

  try {
    const bootstrap = await getBootstrap();
    const rdapBase = findRdapServer(hostname, bootstrap);
    if (!rdapBase) return null;

    const base = rdapBase.endsWith("/") ? rdapBase : `${rdapBase}/`;
    const rdapUrl = `${base}domain/${hostname}`;

    const res = await fetch(rdapUrl, {
      signal: AbortSignal.timeout(RDAP_TIMEOUT_MS),
      headers: { Accept: "application/rdap+json, application/json" },
    });
    if (!res.ok) {
      rdapDomainCache.set(hostname, null);
      return null;
    }

    const data = (await res.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
    };
    const events = data.events ?? [];
    let registration: string | null = null;
    let lastChanged: string | null = null;
    let expiration: string | null = null;

    for (const event of events) {
      const action = event.eventAction?.toLowerCase();
      if (action === "registration" && event.eventDate) {
        registration = event.eventDate;
      } else if (action === "last changed" && event.eventDate) {
        lastChanged = event.eventDate;
      } else if (action === "expiration" && event.eventDate) {
        expiration = event.eventDate;
      }
    }

    if (!registration) {
      rdapDomainCache.set(hostname, null);
      return null;
    }

    const info: DomainRdapInfo = {
      domain: hostname,
      registeredAt: registration,
      updatedAt: lastChanged,
      expiresAt: expiration,
      ageYears: yearsSince(registration),
      rdapUrl,
    };
    rdapDomainCache.set(hostname, info);
    return info;
  } catch {
    return null;
  }
}

export function buildWhatsAppUrl(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `https://wa.me/1${digits}`;
  }
  if (digits.length >= 11 && digits.length <= 15) {
    return `https://wa.me/${digits}`;
  }
  return null;
}
