const DEFAULT_BLUESKY_SERVICE_URL = "https://bsky.social";
const SESSION_FRESH_MS = 90 * 60 * 1000;
const AUTH_TIMEOUT_MS = 4_500;

export interface BlueskyAccessToken {
  accessJwt: string;
  serviceUrl: string;
}

interface CachedBlueskySession {
  accessJwt: string;
  refreshJwt: string;
  obtainedAt: number;
}

interface SessionPayload {
  accessJwt?: unknown;
  refreshJwt?: unknown;
}

let cachedSession: CachedBlueskySession | null = null;
let inFlightTokenPromise: Promise<BlueskyAccessToken | null> | null = null;

function getBlueskyCredentials(): {
  handle: string;
  appPassword: string;
  serviceUrl: string;
} | null {
  const handle = process.env.BLUESKY_HANDLE?.trim();
  const appPassword = process.env.BLUESKY_APP_PASSWORD?.trim();
  if (!handle || !appPassword) return null;
  const serviceUrl = (
    process.env.BLUESKY_SERVICE_URL?.trim() || DEFAULT_BLUESKY_SERVICE_URL
  ).replace(/\/+$/, "");
  return { handle, appPassword, serviceUrl };
}

export function isBlueskyAuthConfigured(): boolean {
  return getBlueskyCredentials() !== null;
}

export function resetBlueskyAuthForTests(): void {
  cachedSession = null;
  inFlightTokenPromise = null;
}

async function parseSessionPayload(
  response: Response
): Promise<{ accessJwt: string; refreshJwt: string } | null> {
  try {
    const data = (await response.json()) as SessionPayload | null;
    if (!data || typeof data.accessJwt !== "string" || !data.accessJwt) {
      return null;
    }
    return {
      accessJwt: data.accessJwt,
      refreshJwt: typeof data.refreshJwt === "string" ? data.refreshJwt : "",
    };
  } catch {
    return null;
  }
}

async function performBlueskyAuth(
  handle: string,
  appPassword: string,
  serviceUrl: string
): Promise<BlueskyAccessToken | null> {
  const existingRefreshJwt = cachedSession?.refreshJwt?.trim();
  if (existingRefreshJwt) {
    try {
      const response = await fetch(
        `${serviceUrl}/xrpc/com.atproto.server.refreshSession`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${existingRefreshJwt}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
        }
      );
      if (response.ok) {
        const payload = await parseSessionPayload(response);
        if (payload) {
          cachedSession = {
            accessJwt: payload.accessJwt,
            refreshJwt: payload.refreshJwt || existingRefreshJwt,
            obtainedAt: Date.now(),
          };
          return { accessJwt: cachedSession.accessJwt, serviceUrl };
        }
      }
    } catch {
      // Fall back to createSession below.
    }
  }

  try {
    const response = await fetch(
      `${serviceUrl}/xrpc/com.atproto.server.createSession`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ identifier: handle, password: appPassword }),
        signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
      }
    );
    if (!response.ok) {
      cachedSession = null;
      return null;
    }
    const payload = await parseSessionPayload(response);
    if (!payload) {
      cachedSession = null;
      return null;
    }
    cachedSession = {
      accessJwt: payload.accessJwt,
      refreshJwt: payload.refreshJwt,
      obtainedAt: Date.now(),
    };
    return { accessJwt: cachedSession.accessJwt, serviceUrl };
  } catch {
    return null;
  }
}

export async function getBlueskyAccessToken(
  forceRefresh = false
): Promise<BlueskyAccessToken | null> {
  const credentials = getBlueskyCredentials();
  if (!credentials) return null;
  const { handle, appPassword, serviceUrl } = credentials;

  if (
    !forceRefresh &&
    cachedSession &&
    cachedSession.accessJwt &&
    Date.now() - cachedSession.obtainedAt < SESSION_FRESH_MS
  ) {
    return { accessJwt: cachedSession.accessJwt, serviceUrl };
  }

  if (inFlightTokenPromise) return inFlightTokenPromise;

  const promise = performBlueskyAuth(handle, appPassword, serviceUrl).finally(
    () => {
      if (inFlightTokenPromise === promise) {
        inFlightTokenPromise = null;
      }
    }
  );
  inFlightTokenPromise = promise;
  return promise;
}

export async function fetchBlueskyAuthenticated(
  pathAndQuery: string,
  timeoutMs = 6_000
): Promise<Response | null> {
  const token = await getBlueskyAccessToken(false);
  if (!token) return null;
  const normalizedPath = pathAndQuery.replace(/^\/+/, "");
  const url = `${token.serviceUrl}/xrpc/${normalizedPath}`;

  const request = (accessJwt: string): Promise<Response> =>
    fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessJwt}`,
        Accept: "application/json",
        "User-Agent": "FindLeadsRadar/1.0 (+https://findleads.dev)",
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });

  try {
    const first = await request(token.accessJwt);
    if (first.status === 401) {
      const refreshed = await getBlueskyAccessToken(true);
      if (!refreshed) return null;
      return await request(refreshed.accessJwt);
    }
    if (first.status === 400) {
      let bodyText = "";
      try {
        bodyText = await first.clone().text();
      } catch {
        bodyText = "";
      }
      if (!/ExpiredToken/i.test(bodyText)) return first;
      const refreshed = await getBlueskyAccessToken(true);
      if (!refreshed) return null;
      return await request(refreshed.accessJwt);
    }
    return first;
  } catch {
    return null;
  }
}
