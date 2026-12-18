import { normalizeLeadUrlForDiff } from "@/lib/radar/store";
import { createServiceRoleClient } from "@/lib/supabase/server";

const MAX_MEMORY_USERS = 500;

const globalForDismissed = globalThis as typeof globalThis & {
  __findLeadsDismissedByUser?: Map<string, Set<string>>;
};

function getMemoryDismissedMap(): Map<string, Set<string>> {
  if (!globalForDismissed.__findLeadsDismissedByUser) {
    globalForDismissed.__findLeadsDismissedByUser = new Map();
  }
  return globalForDismissed.__findLeadsDismissedByUser;
}

function getOrCreateUserSet(userId: string): Set<string> {
  const map = getMemoryDismissedMap();
  if (!map.has(userId)) {
    if (map.size >= MAX_MEMORY_USERS) {
      const oldest = map.keys().next().value;
      if (oldest) map.delete(oldest);
    }
    map.set(userId, new Set<string>());
  }
  return map.get(userId)!;
}

export async function getDismissedUrlsForUser(
  userId: string
): Promise<Set<string>> {
  const urls = new Set<string>(getMemoryDismissedMap().get(userId) ?? []);
  if (!userId) return urls;

  try {
    const admin = createServiceRoleClient();
    if (!admin) return urls;

    const { data, error } = await admin
      .from("dismissed_leads")
      .select("normalized_url")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(500);

    if (!error && Array.isArray(data)) {
      const memSet = getOrCreateUserSet(userId);
      for (const row of data as Array<{ normalized_url?: string }>) {
        if (typeof row.normalized_url === "string" && row.normalized_url) {
          const clean = normalizeLeadUrlForDiff(row.normalized_url);
          if (clean) {
            urls.add(clean);
            memSet.add(clean);
          }
        }
      }
    }
  } catch {
    // Graceful fallback to in-memory set when table is unmigrated
  }

  return urls;
}

export async function dismissLeadUrlForUser(
  userId: string,
  url: string,
  host?: string | null
): Promise<string> {
  const normalizedUrl = normalizeLeadUrlForDiff(url);
  if (!userId || !normalizedUrl) return normalizedUrl;

  getOrCreateUserSet(userId).add(normalizedUrl);

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      await admin.from("dismissed_leads").upsert(
        {
          user_id: userId,
          normalized_url: normalizedUrl,
          host: host?.trim() || null,
        },
        { onConflict: "user_id,normalized_url" }
      );
    }
  } catch {
    // Fail-safe: in-memory dismissal still suppresses repeats cleanly
  }

  return normalizedUrl;
}

export async function undismissLeadUrlForUser(
  userId: string,
  url: string
): Promise<string> {
  const normalizedUrl = normalizeLeadUrlForDiff(url);
  if (!userId || !normalizedUrl) return normalizedUrl;

  getMemoryDismissedMap().get(userId)?.delete(normalizedUrl);

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      await admin
        .from("dismissed_leads")
        .delete()
        .eq("user_id", userId)
        .eq("normalized_url", normalizedUrl);
    }
  } catch {
    // Fail-safe
  }

  return normalizedUrl;
}
