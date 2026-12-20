import { createServiceRoleClient } from "@/lib/supabase/server";
import type { DeviceType } from "@/lib/admin/telemetry";

export type AdminRange = "24h" | "7d" | "30d";

export interface AdminKpiSummary {
  uniqueVisitors: number;
  totalPageviews: number;
  avgDurationMs: number;
  totalUsers: number;
  newUsersInRange: number;
  proUsers: number;
  scansInRange: number;
  dossiersInRange: number;
}

export interface AdminBreakdownItem {
  label: string;
  value: number;
}

export interface AdminRecentVisit {
  id: string;
  path: string;
  city: string | null;
  country: string | null;
  referrer: string | null;
  referrerHost: string | null;
  deviceType: DeviceType;
  os: string | null;
  browser: string | null;
  durationMs: number;
  maxScrollPct: number;
  createdAt: string;
  userEmail: string | null;
  userId: string | null;
}

export interface AdminUserRow {
  id: string;
  email: string | null;
  plan: "free" | "pro";
  createdAt: string;
  scansCount: number;
  dossiersCount: number;
  savedLeadsCount: number;
  repliedCount: number;
  wonCount: number;
  monitorsCount: number;
  visitsCount: number;
  totalDwellMs: number;
  lastActiveAt: string | null;
}

export interface AdminOverview {
  range: AdminRange;
  telemetryReady: boolean;
  generatedAt: string;
  kpis: AdminKpiSummary;
  topReferrers: AdminBreakdownItem[];
  topLocations: AdminBreakdownItem[];
  devices: AdminBreakdownItem[];
  browsers: AdminBreakdownItem[];
  topPages: AdminBreakdownItem[];
  recentVisits: AdminRecentVisit[];
  users: AdminUserRow[];
}

export interface AdminUserActivity {
  profile: {
    id: string;
    email: string | null;
    plan: "free" | "pro";
    createdAt: string;
  } | null;
  scans: Array<{
    id: string;
    host: string;
    productUrl: string;
    createdAt: string;
  }>;
  dossiers: Array<{
    id: string;
    inputQuery: string;
    fullName: string | null;
    companyName: string | null;
    bestEmailStatus: string;
    createdAt: string;
  }>;
  pipeline: { new: number; replied: number; won: number };
  activeMonitors: number;
  visits: Array<{
    path: string;
    referrerHost: string | null;
    city: string | null;
    country: string | null;
    deviceType: DeviceType;
    os: string | null;
    browser: string | null;
    durationMs: number;
    createdAt: string;
  }>;
  telemetryReady: boolean;
}

function rangeToWindowMs(range: AdminRange): number {
  if (range === "24h") return 24 * 60 * 60 * 1000;
  if (range === "7d") return 7 * 24 * 60 * 60 * 1000;
  return 30 * 24 * 60 * 60 * 1000;
}

function toIso(value: unknown, fallback = new Date(0).toISOString()): string {
  if (typeof value === "string" && value.trim()) return value;
  return fallback;
}

function isMissingTableError(error: unknown): boolean {
  if (!error) return false;
  const message =
    typeof error === "object" && error && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : String(error);
  const code =
    typeof error === "object" && error && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    /does not exist|schema cache|site_visits/i.test(message)
  );
}

function topN(counts: Map<string, number>, limit = 8): AdminBreakdownItem[] {
  return [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    .slice(0, limit);
}

function bump(counts: Map<string, number>, key: string | null | undefined) {
  const clean = (key ?? "").trim();
  if (!clean) return;
  counts.set(clean, (counts.get(clean) ?? 0) + 1);
}

export async function getAdminOverview(params: {
  range: AdminRange;
  excludeAdminEmails?: string[];
}): Promise<AdminOverview> {
  const { range } = params;
  const adminEmailSet = new Set(
    (params.excludeAdminEmails ?? []).map((email) => email.trim().toLowerCase())
  );
  const sinceIso = new Date(Date.now() - rangeToWindowMs(range)).toISOString();
  const generatedAt = new Date().toISOString();

  const empty: AdminOverview = {
    range,
    telemetryReady: false,
    generatedAt,
    kpis: {
      uniqueVisitors: 0,
      totalPageviews: 0,
      avgDurationMs: 0,
      totalUsers: 0,
      newUsersInRange: 0,
      proUsers: 0,
      scansInRange: 0,
      dossiersInRange: 0,
    },
    topReferrers: [],
    topLocations: [],
    devices: [],
    browsers: [],
    topPages: [],
    recentVisits: [],
    users: [],
  };

  const admin = createServiceRoleClient();
  if (!admin) return empty;

  let telemetryReady = true;
  type VisitRow = {
    id: string;
    session_id: string;
    visitor_hash: string;
    user_id: string | null;
    path: string;
    referrer: string | null;
    referrer_host: string | null;
    country: string | null;
    region: string | null;
    city: string | null;
    device_type: string | null;
    os: string | null;
    browser: string | null;
    duration_ms: number | null;
    max_scroll_pct: number | null;
    created_at: string;
  };
  let visits: VisitRow[] = [];

  try {
    const { data, error } = await admin
      .from("site_visits")
      .select(
        "id, session_id, visitor_hash, user_id, path, referrer, referrer_host, country, region, city, device_type, os, browser, duration_ms, max_scroll_pct, created_at"
      )
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) {
      if (isMissingTableError(error)) {
        telemetryReady = false;
      }
    } else if (Array.isArray(data)) {
      visits = data as VisitRow[];
    }
  } catch {
    telemetryReady = false;
  }

  const [
    profilesResult,
    scansResult,
    dossiersResult,
    savedLeadsResult,
    monitorsResult,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("id, email, plan, created_at")
      .order("created_at", { ascending: false })
      .limit(5000),
    admin
      .from("scans")
      .select("id, user_id, host, created_at")
      .gte("created_at", sinceIso)
      .limit(5000),
    admin
      .from("lead_dossiers")
      .select("id, user_id, created_at")
      .gte("created_at", sinceIso)
      .limit(5000),
    admin.from("saved_leads").select("id, user_id, status, created_at").limit(10000),
    admin.from("monitors").select("id, user_id, active, created_at").limit(5000),
  ]);

  const profileRows = Array.isArray(profilesResult.data)
    ? (profilesResult.data as Array<{
        id: string;
        email: string | null;
        plan: string | null;
        created_at: string | null;
      }>)
    : [];
  const emailById = new Map<string, string | null>();
  for (const row of profileRows) {
    emailById.set(row.id, row.email ?? null);
  }

  if (adminEmailSet.size > 0) {
    visits = visits.filter((visit) => {
      if (!visit.user_id) return true;
      const email = (emailById.get(visit.user_id) ?? "").trim().toLowerCase();
      return !email || !adminEmailSet.has(email);
    });
  }

  const uniqueVisitorsSet = new Set<string>();
  const referrerCounts = new Map<string, number>();
  const locationCounts = new Map<string, number>();
  const deviceCounts = new Map<string, number>();
  const browserCounts = new Map<string, number>();
  const pageCounts = new Map<string, number>();
  const visitsByUser = new Map<string, { count: number; dwell: number }>();
  let totalDuration = 0;

  for (const visit of visits) {
    uniqueVisitorsSet.add(visit.visitor_hash);
    bump(referrerCounts, visit.referrer_host || "Direct");
    const location =
      visit.city && visit.country
        ? `${visit.city}, ${visit.country}`
        : visit.country || visit.city || "Unknown";
    bump(locationCounts, location);
    bump(deviceCounts, visit.device_type || "desktop");
    bump(browserCounts, visit.browser || "Unknown");
    bump(pageCounts, visit.path);
    totalDuration += Math.max(0, Number(visit.duration_ms) || 0);
    if (visit.user_id) {
      const current = visitsByUser.get(visit.user_id) ?? { count: 0, dwell: 0 };
      current.count += 1;
      current.dwell += Math.max(0, Number(visit.duration_ms) || 0);
      visitsByUser.set(visit.user_id, current);
    }
  }

  const scanRows = Array.isArray(scansResult.data)
    ? (scansResult.data as Array<{ id: string; user_id: string | null; host: string; created_at: string }>)
    : [];
  const dossierRows = Array.isArray(dossiersResult.data)
    ? (dossiersResult.data as Array<{ id: string; user_id: string | null; created_at: string }>)
    : [];
  const savedLeadRows = Array.isArray(savedLeadsResult.data)
    ? (savedLeadsResult.data as Array<{ id: string; user_id: string | null; status: string; created_at: string }>)
    : [];
  const monitorRows = Array.isArray(monitorsResult.data)
    ? (monitorsResult.data as Array<{ id: string; user_id: string | null; active: boolean; created_at: string }>)
    : [];

  const scansByUser = new Map<string, number>();
  for (const row of scanRows) {
    if (row.user_id) scansByUser.set(row.user_id, (scansByUser.get(row.user_id) ?? 0) + 1);
  }
  const dossiersByUser = new Map<string, number>();
  for (const row of dossierRows) {
    if (row.user_id) dossiersByUser.set(row.user_id, (dossiersByUser.get(row.user_id) ?? 0) + 1);
  }
  const savedByUser = new Map<string, number>();
  const repliedByUser = new Map<string, number>();
  const wonByUser = new Map<string, number>();
  for (const row of savedLeadRows) {
    if (!row.user_id) continue;
    savedByUser.set(row.user_id, (savedByUser.get(row.user_id) ?? 0) + 1);
    if (row.status === "replied") {
      repliedByUser.set(row.user_id, (repliedByUser.get(row.user_id) ?? 0) + 1);
    } else if (row.status === "won") {
      wonByUser.set(row.user_id, (wonByUser.get(row.user_id) ?? 0) + 1);
    }
  }
  const monitorsByUser = new Map<string, number>();
  for (const row of monitorRows) {
    if (row.user_id && row.active) {
      monitorsByUser.set(row.user_id, (monitorsByUser.get(row.user_id) ?? 0) + 1);
    }
  }

  const lastVisitByUser = new Map<string, string>();
  for (const visit of visits) {
    if (visit.user_id && !lastVisitByUser.has(visit.user_id)) {
      lastVisitByUser.set(visit.user_id, visit.created_at);
    }
  }

  const sinceMs = Date.parse(sinceIso);
  const newUsersInRange = profileRows.filter((row) => {
    const created = Date.parse(row.created_at ?? "");
    return Number.isFinite(created) && created >= sinceMs;
  }).length;
  const proUsers = profileRows.filter((row) => row.plan === "pro").length;

  const users: AdminUserRow[] = profileRows.map((row) => {
    const visitStats = visitsByUser.get(row.id) ?? { count: 0, dwell: 0 };
    return {
      id: row.id,
      email: row.email ?? null,
      plan: row.plan === "pro" ? "pro" : "free",
      createdAt: toIso(row.created_at),
      scansCount: scansByUser.get(row.id) ?? 0,
      dossiersCount: dossiersByUser.get(row.id) ?? 0,
      savedLeadsCount: savedByUser.get(row.id) ?? 0,
      repliedCount: repliedByUser.get(row.id) ?? 0,
      wonCount: wonByUser.get(row.id) ?? 0,
      monitorsCount: monitorsByUser.get(row.id) ?? 0,
      visitsCount: visitStats.count,
      totalDwellMs: visitStats.dwell,
      lastActiveAt:
        lastVisitByUser.get(row.id) ?? (row.created_at ? toIso(row.created_at) : null),
    };
  });

  const recentVisits: AdminRecentVisit[] = visits.slice(0, 100).map((visit) => ({
    id: visit.id,
    path: visit.path,
    city: visit.city ?? null,
    country: visit.country ?? null,
    referrer: visit.referrer ?? null,
    referrerHost: visit.referrer_host ?? null,
    deviceType:
      visit.device_type === "mobile" || visit.device_type === "tablet"
        ? visit.device_type
        : "desktop",
    os: visit.os ?? null,
    browser: visit.browser ?? null,
    durationMs: Math.max(0, Number(visit.duration_ms) || 0),
    maxScrollPct: Math.max(0, Number(visit.max_scroll_pct) || 0),
    createdAt: visit.created_at,
    userEmail: visit.user_id ? emailById.get(visit.user_id) ?? null : null,
    userId: visit.user_id ?? null,
  }));

  return {
    range,
    telemetryReady,
    generatedAt,
    kpis: {
      uniqueVisitors: uniqueVisitorsSet.size,
      totalPageviews: visits.length,
      avgDurationMs:
        visits.length > 0 ? Math.round(totalDuration / visits.length) : 0,
      totalUsers: profileRows.length,
      newUsersInRange,
      proUsers,
      scansInRange: scanRows.length,
      dossiersInRange: dossierRows.length,
    },
    topReferrers: topN(referrerCounts),
    topLocations: topN(locationCounts),
    devices: topN(deviceCounts),
    browsers: topN(browserCounts),
    topPages: topN(pageCounts),
    recentVisits,
    users,
  };
}

export async function getAdminUserActivity(
  userId: string
): Promise<AdminUserActivity> {
  const empty: AdminUserActivity = {
    profile: null,
    scans: [],
    dossiers: [],
    pipeline: { new: 0, replied: 0, won: 0 },
    activeMonitors: 0,
    visits: [],
    telemetryReady: false,
  };
  const admin = createServiceRoleClient();
  if (!admin) return empty;

  const [profileRes, scansRes, dossiersRes, leadsRes, monitorsRes] =
    await Promise.all([
      admin
        .from("profiles")
        .select("id, email, plan, created_at")
        .eq("id", userId)
        .maybeSingle(),
      admin
        .from("scans")
        .select("id, host, product_url, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(15),
      admin
        .from("lead_dossiers")
        .select("id, input_query, full_name, company_name, best_email_status, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(15),
      admin.from("saved_leads").select("id, status").eq("user_id", userId),
      admin.from("monitors").select("id, active").eq("user_id", userId),
    ]);

  let telemetryReady = true;
  type VisitRow = {
    path: string;
    referrer_host: string | null;
    city: string | null;
    country: string | null;
    device_type: string | null;
    os: string | null;
    browser: string | null;
    duration_ms: number | null;
    created_at: string;
  };
  let visits: VisitRow[] = [];
  try {
    const { data, error } = await admin
      .from("site_visits")
      .select(
        "path, referrer_host, city, country, device_type, os, browser, duration_ms, created_at"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(25);
    if (error) {
      if (isMissingTableError(error)) telemetryReady = false;
    } else if (Array.isArray(data)) {
      visits = data as VisitRow[];
    }
  } catch {
    telemetryReady = false;
  }

  const profile = profileRes.data as
    | { id: string; email: string | null; plan: string | null; created_at: string | null }
    | null;
  const scanRows = Array.isArray(scansRes.data)
    ? (scansRes.data as Array<{ id: string; host: string; product_url: string; created_at: string }>)
    : [];
  const dossierRows = Array.isArray(dossiersRes.data)
    ? (dossiersRes.data as Array<{
        id: string;
        input_query: string;
        full_name: string | null;
        company_name: string | null;
        best_email_status: string;
        created_at: string;
      }>)
    : [];
  const leadRows = Array.isArray(leadsRes.data)
    ? (leadsRes.data as Array<{ id: string; status: string }>)
    : [];
  const monitorRows = Array.isArray(monitorsRes.data)
    ? (monitorsRes.data as Array<{ id: string; active: boolean }>)
    : [];

  const pipeline = { new: 0, replied: 0, won: 0 };
  for (const row of leadRows) {
    if (row.status === "replied") pipeline.replied += 1;
    else if (row.status === "won") pipeline.won += 1;
    else pipeline.new += 1;
  }

  return {
    profile: profile
      ? {
          id: profile.id,
          email: profile.email ?? null,
          plan: profile.plan === "pro" ? "pro" : "free",
          createdAt: toIso(profile.created_at),
        }
      : null,
    scans: scanRows.map((row) => ({
      id: row.id,
      host: row.host,
      productUrl: row.product_url,
      createdAt: row.created_at,
    })),
    dossiers: dossierRows.map((row) => ({
      id: row.id,
      inputQuery: row.input_query,
      fullName: row.full_name ?? null,
      companyName: row.company_name ?? null,
      bestEmailStatus: row.best_email_status ?? "not_found",
      createdAt: row.created_at,
    })),
    pipeline,
    activeMonitors: monitorRows.filter((row) => row.active).length,
    visits: visits.map((row) => ({
      path: row.path,
      referrerHost: row.referrer_host ?? null,
      city: row.city ?? null,
      country: row.country ?? null,
      deviceType:
        row.device_type === "mobile" || row.device_type === "tablet"
          ? row.device_type
          : "desktop",
      os: row.os ?? null,
      browser: row.browser ?? null,
      durationMs: Math.max(0, Number(row.duration_ms) || 0),
      createdAt: row.created_at,
    })),
    telemetryReady,
  };
}
