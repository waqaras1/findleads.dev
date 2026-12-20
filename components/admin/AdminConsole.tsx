"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  FindLeadsMark,
  RefreshIcon,
  SearchIcon,
  XCloseIcon,
} from "@/components/icons/PlatformIcons";
import { formatDurationShort } from "@/lib/admin/telemetry";
import type {
  AdminBreakdownItem,
  AdminOverview,
  AdminRange,
  AdminRecentVisit,
  AdminUserActivity,
  AdminUserRow,
} from "@/lib/admin/queries";

interface AdminConsoleProps {
  initialOverview: AdminOverview;
  adminEmail: string;
}

type ConsoleTab = "traffic" | "users";

const RANGES: AdminRange[] = ["24h", "7d", "30d"];

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatDateShort(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function relativeTime(iso: string | null): string {
  if (!iso) return "Never";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const diff = Date.now() - ms;
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function BreakdownCard({
  title,
  items,
  emptyLabel = "No data in range",
}: {
  title: string;
  items: AdminBreakdownItem[];
  emptyLabel?: string;
}) {
  const max = items.reduce((acc, item) => Math.max(acc, item.value), 0) || 1;
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
        {title}
      </p>
      {items.length === 0 ? (
        <p className="mt-3 text-[12px] text-zinc-500">{emptyLabel}</p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {items.map((item) => {
            const width = Math.max(4, Math.round((item.value / max) * 100));
            return (
              <div key={item.label}>
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[12px] text-zinc-300">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-zinc-400">
                    {item.value}
                  </span>
                </div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/[0.05]">
                  <div
                    className="h-full rounded-full bg-[#10B981]"
                    style={{ width: `${width}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PlanBadge({ plan }: { plan: "free" | "pro" }) {
  if (plan === "pro") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-zinc-100">
        <span
          aria-hidden="true"
          className="h-[6px] w-[6px] shrink-0 rounded-full bg-[#10B981]"
        />
        <span>Pro</span>
      </span>
    );
  }
  return <span className="text-[12px] text-zinc-500">Free</span>;
}

function LocationCell({
  city,
  country,
}: {
  city: string | null;
  country: string | null;
}) {
  const text =
    city && country ? `${city}, ${country}` : country || city || "Unknown";
  return <span className="text-[12px] text-zinc-300">{text}</span>;
}

function DeviceCell({
  deviceType,
  os,
  browser,
}: {
  deviceType: string;
  os: string | null;
  browser: string | null;
}) {
  const detail = [os, browser].filter(Boolean).join(" · ");
  return (
    <div className="min-w-0">
      <p className="text-[12px] capitalize text-zinc-300">{deviceType}</p>
      {detail && (
        <p className="truncate font-mono text-[10.5px] text-zinc-500">{detail}</p>
      )}
    </div>
  );
}

export function AdminConsole({
  initialOverview,
  adminEmail,
}: AdminConsoleProps) {
  const [range, setRange] = useState<AdminRange>(initialOverview.range);
  const [excludeSelf, setExcludeSelf] = useState(false);
  const [overview, setOverview] = useState<AdminOverview>(initialOverview);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<ConsoleTab>("traffic");
  const [visitSearch, setVisitSearch] = useState("");
  const [visitFilter, setVisitFilter] = useState<"all" | "signed">("all");
  const [userSearch, setUserSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<"all" | "pro" | "free">("all");
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const [drawerActivity, setDrawerActivity] =
    useState<AdminUserActivity | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const fetchOverview = useCallback(
    async (nextRange: AdminRange, nextExcludeSelf: boolean) => {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      setLoadError(null);
      try {
        const params = new URLSearchParams({ range: nextRange });
        if (nextExcludeSelf) params.set("excludeSelf", "1");
        const response = await fetch(`/api/admin/overview?${params.toString()}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(`Request failed (${response.status})`);
        }
        const data = (await response.json()) as AdminOverview;
        if (requestId === requestIdRef.current) {
          setOverview(data);
        }
      } catch {
        if (requestId === requestIdRef.current) {
          setLoadError("Unable to refresh analytics right now.");
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (range === initialOverview.range && !excludeSelf) return;
    void Promise.resolve().then(() => fetchOverview(range, excludeSelf));
  }, [range, excludeSelf, fetchOverview, initialOverview.range]);

  const openUserDrawer = useCallback(async (userId: string) => {
    setDrawerUserId(userId);
    setDrawerActivity(null);
    setDrawerError(null);
    setDrawerLoading(true);
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`Request failed (${response.status})`);
      }
      const data = (await response.json()) as AdminUserActivity;
      setDrawerActivity(data);
    } catch {
      setDrawerError("Unable to load user activity.");
    } finally {
      setDrawerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!drawerUserId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerUserId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerUserId]);

  const filteredVisits = useMemo(() => {
    const query = visitSearch.trim().toLowerCase();
    return overview.recentVisits.filter((visit) => {
      if (visitFilter === "signed" && !visit.userEmail) return false;
      if (!query) return true;
      const haystack = [
        visit.path,
        visit.city,
        visit.country,
        visit.referrerHost,
        visit.referrer,
        visit.userEmail,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [overview.recentVisits, visitSearch, visitFilter]);

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    return overview.users.filter((user) => {
      if (planFilter !== "all" && user.plan !== planFilter) return false;
      if (!query) return true;
      return (user.email ?? "").toLowerCase().includes(query);
    });
  }, [overview.users, userSearch, planFilter]);

  const conversionPct =
    overview.kpis.totalUsers > 0
      ? ((overview.kpis.proUsers / overview.kpis.totalUsers) * 100).toFixed(1)
      : "0.0";

  const drawerUser = drawerUserId
    ? overview.users.find((user) => user.id === drawerUserId) ?? null
    : null;

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA]">
      <div className="mx-auto w-full max-w-[1220px] px-5 py-7 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <FindLeadsMark className="h-7 w-7 shrink-0" />
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="fl-silver-text text-[21px] font-semibold tracking-[-0.03em]">
                  Admin Console
                </h1>
                <span className="rounded-md border border-white/[0.10] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-400">
                  Read-only
                </span>
              </div>
              <p className="mt-0.5 text-[12px] text-zinc-500">{adminEmail}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Time range"
              className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#0E0E11] p-0.5"
            >
              {RANGES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setRange(option)}
                  aria-pressed={range === option}
                  className={`cursor-pointer rounded-md px-2.5 py-1 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                    range === option
                      ? "bg-[#17171C] text-white"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2.5 py-1.5 text-[11.5px] text-zinc-300">
              <input
                type="checkbox"
                checked={excludeSelf}
                onChange={(event) => setExcludeSelf(event.target.checked)}
                className="h-3.5 w-3.5 accent-[#10B981]"
              />
              <span>Hide admin traffic</span>
            </label>

            <button
              type="button"
              onClick={() => void fetchOverview(range, excludeSelf)}
              disabled={loading}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0E0E11] px-2.5 py-1.5 text-[11.5px] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshIcon
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>

            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.22] hover:text-white"
            >
              <span>Dashboard</span>
              <ArrowRightIcon className="h-3 w-3" />
            </Link>
          </div>
        </header>

        {loadError && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-amber-500/25 bg-[#141210] px-4 py-3 text-[12.5px] text-amber-200"
          >
            {loadError}
          </div>
        )}

        {!overview.telemetryReady && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-500/25 bg-[#141210] px-4 py-3"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[12.5px] font-medium text-amber-100">
                Visit telemetry table is not ready yet
              </p>
              <p className="text-[12px] leading-relaxed text-amber-200/80">
                Run the idempotent SQL in supabase/schema.sql (public.site_visits)
                inside the Supabase SQL Editor to start collecting first-party
                website visits. User Activity below works normally.
              </p>
            </div>
          </div>
        )}

        <section
          aria-label="Key metrics"
          className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5"
        >
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
              Unique Visitors
            </p>
            <p className="mt-2 text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-white">
              {overview.kpis.uniqueVisitors.toLocaleString()}
            </p>
            <p className="mt-2 text-[11.5px] tabular-nums text-zinc-500">
              {overview.kpis.totalPageviews.toLocaleString()} views
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
              Avg. Time on Site
            </p>
            <p className="mt-2 text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-white">
              {formatDurationShort(overview.kpis.avgDurationMs)}
            </p>
            <p className="mt-2 text-[11.5px] text-zinc-500">
              Per pageview in range
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
              Total Users
            </p>
            <p className="mt-2 text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-white">
              {overview.kpis.totalUsers.toLocaleString()}
            </p>
            <p className="mt-2 text-[11.5px] tabular-nums text-zinc-500">
              +{overview.kpis.newUsersInRange.toLocaleString()} in range
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
              Pro Subscribers
            </p>
            <p className="mt-2 text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-white">
              {overview.kpis.proUsers.toLocaleString()}
            </p>
            <p className="mt-2 text-[11.5px] tabular-nums text-zinc-500">
              {conversionPct}% conversion
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
              Product Activity
            </p>
            <p className="mt-2 text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em] text-white">
              {(overview.kpis.scansInRange + overview.kpis.dossiersInRange).toLocaleString()}
            </p>
            <p className="mt-2 text-[11.5px] tabular-nums text-zinc-500">
              {overview.kpis.scansInRange.toLocaleString()} scans ·{" "}
              {overview.kpis.dossiersInRange.toLocaleString()} lookups
            </p>
          </div>
        </section>

        <div className="mt-6 flex items-center gap-1 border-b border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab("traffic")}
            aria-pressed={tab === "traffic"}
            className={`cursor-pointer border-b-2 px-3 py-2 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
              tab === "traffic"
                ? "border-[#10B981] text-white"
                : "border-transparent text-zinc-500 hover:text-zinc-200"
            }`}
          >
            Traffic &amp; Visits
          </button>
          <button
            type="button"
            onClick={() => setTab("users")}
            aria-pressed={tab === "users"}
            className={`cursor-pointer border-b-2 px-3 py-2 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
              tab === "users"
                ? "border-[#10B981] text-white"
                : "border-transparent text-zinc-500 hover:text-zinc-200"
            }`}
          >
            Users &amp; Activity
          </button>
        </div>

        {tab === "traffic" && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
              <BreakdownCard title="Top Referrers" items={overview.topReferrers} />
              <BreakdownCard title="Locations" items={overview.topLocations} />
              <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
                  Devices &amp; Browsers
                </p>
                <div className="mt-3 space-y-1.5">
                  {overview.devices.length === 0 ? (
                    <p className="text-[12px] text-zinc-500">No data in range</p>
                  ) : (
                    overview.devices.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between text-[12px]"
                      >
                        <span className="capitalize text-zinc-300">
                          {item.label}
                        </span>
                        <span className="font-mono text-[11.5px] tabular-nums text-zinc-400">
                          {item.value}
                        </span>
                      </div>
                    ))
                  )}
                </div>
                {overview.browsers.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3">
                    {overview.browsers.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between text-[12px]"
                      >
                        <span className="text-zinc-400">{item.label}</span>
                        <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                          {item.value}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <BreakdownCard title="Top Pages" items={overview.topPages} />
            </div>

            <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
                <div>
                  <p className="text-[13px] font-semibold text-white">
                    Live Visit Log
                  </p>
                  <p className="text-[11.5px] text-zinc-500">
                    Latest {overview.recentVisits.length} visits in range
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={visitSearch}
                      onChange={(event) => setVisitSearch(event.target.value)}
                      placeholder="Path, city, referrer, email"
                      aria-label="Search visits"
                      className="w-[220px] rounded-lg border border-white/[0.08] bg-[#09090B] py-1.5 pr-2.5 pl-8 text-[12px] text-white placeholder:text-zinc-600 focus:border-white/20 focus:outline-none"
                    />
                  </div>
                  <div
                    role="group"
                    aria-label="Visit filter"
                    className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#09090B] p-0.5"
                  >
                    {(
                      [
                        ["all", "All"],
                        ["signed", "Signed-in only"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setVisitFilter(value)}
                        aria-pressed={visitFilter === value}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                          visitFilter === value
                            ? "bg-[#17171C] text-white"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredVisits.length === 0 ? (
                <div className="px-4 py-10 text-center text-[12.5px] text-zinc-500">
                  {overview.telemetryReady
                    ? "No visits match the current filters."
                    : "Visit telemetry will appear here after the SQL table is created."}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-white/[0.06] font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                        <th className="px-4 py-2.5 font-medium">When</th>
                        <th className="px-4 py-2.5 font-medium">Page</th>
                        <th className="px-4 py-2.5 font-medium">Location</th>
                        <th className="px-4 py-2.5 font-medium">Referrer</th>
                        <th className="px-4 py-2.5 font-medium">Device</th>
                        <th className="px-4 py-2.5 font-medium">Time</th>
                        <th className="px-4 py-2.5 font-medium">Visitor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {filteredVisits.map((visit: AdminRecentVisit) => (
                        <tr
                          key={visit.id}
                          className="text-[12px] transition-colors hover:bg-white/[0.02]"
                        >
                          <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] tabular-nums text-zinc-400">
                            {formatDateTime(visit.createdAt)}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-mono text-[11.5px] text-zinc-200">
                              {visit.path}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <LocationCell
                              city={visit.city}
                              country={visit.country}
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="text-zinc-400">
                              {visit.referrerHost || "Direct"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <DeviceCell
                              deviceType={visit.deviceType}
                              os={visit.os}
                              browser={visit.browser}
                            />
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] tabular-nums text-zinc-300">
                            {formatDurationShort(visit.durationMs)}
                          </td>
                          <td className="px-4 py-2.5">
                            {visit.userId && visit.userEmail ? (
                              <button
                                type="button"
                                onClick={() => void openUserDrawer(visit.userId!)}
                                className="cursor-pointer text-left text-[12px] text-zinc-200 underline decoration-white/20 underline-offset-2 transition-colors hover:text-white hover:decoration-white/60"
                              >
                                {visit.userEmail}
                              </button>
                            ) : (
                              <span className="text-zinc-500">Anonymous</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "users" && (
          <div className="mt-5 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
              <div>
                <p className="text-[13px] font-semibold text-white">
                  Users &amp; Activity
                </p>
                <p className="text-[11.5px] text-zinc-500">
                  {overview.users.length.toLocaleString()} accounts
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(event) => setUserSearch(event.target.value)}
                    placeholder="Search by email"
                    aria-label="Search users by email"
                    className="w-[220px] rounded-lg border border-white/[0.08] bg-[#09090B] py-1.5 pr-2.5 pl-8 text-[12px] text-white placeholder:text-zinc-600 focus:border-white/20 focus:outline-none"
                  />
                </div>
                <div
                  role="group"
                  aria-label="Plan filter"
                  className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#09090B] p-0.5"
                >
                  {(
                    [
                      ["all", "All"],
                      ["pro", "Pro"],
                      ["free", "Free"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setPlanFilter(value)}
                      aria-pressed={planFilter === value}
                      className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                        planFilter === value
                          ? "bg-[#17171C] text-white"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12.5px] text-zinc-500">
                No users match the current filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-white/[0.06] font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                      <th className="px-4 py-2.5 font-medium">User</th>
                      <th className="px-4 py-2.5 font-medium">Plan</th>
                      <th className="px-4 py-2.5 font-medium">Joined</th>
                      <th className="px-4 py-2.5 font-medium">Scans</th>
                      <th className="px-4 py-2.5 font-medium">Research</th>
                      <th className="px-4 py-2.5 font-medium">Pipeline</th>
                      <th className="px-4 py-2.5 font-medium">Monitors</th>
                      <th className="px-4 py-2.5 font-medium">Tracked Time</th>
                      <th className="px-4 py-2.5 font-medium">Last Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {filteredUsers.map((user: AdminUserRow) => (
                      <tr
                        key={user.id}
                        onClick={() => void openUserDrawer(user.id)}
                        className="cursor-pointer text-[12px] transition-colors hover:bg-white/[0.025]"
                      >
                        <td className="px-4 py-2.5">
                          <span className="text-[12px] text-zinc-200">
                            {user.email || "No email"}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <PlanBadge plan={user.plan} />
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] tabular-nums text-zinc-400">
                          {formatDateShort(user.createdAt)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11.5px] tabular-nums text-zinc-300">
                          {user.scansCount}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11.5px] tabular-nums text-zinc-300">
                          {user.dossiersCount}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11.5px] tabular-nums text-zinc-300">
                          {user.savedLeadsCount}
                          <span className="text-zinc-500">
                            {" "}
                            · {user.repliedCount} replied
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11.5px] tabular-nums text-zinc-300">
                          {user.monitorsCount}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11.5px] tabular-nums text-zinc-300">
                          {formatDurationShort(user.totalDwellMs)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-[12px] text-zinc-400">
                          {relativeTime(user.lastActiveAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {drawerUserId && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={() => setDrawerUserId(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="User activity details"
            onClick={(event) => event.stopPropagation()}
            className="relative flex h-full w-full max-w-[460px] flex-col border-l border-white/[0.10] bg-[#0E0E11] shadow-[-30px_0_80px_rgba(0,0,0,0.6)]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                  User Activity
                </p>
                <p className="mt-0.5 truncate text-[14px] font-semibold text-white">
                  {drawerActivity?.profile?.email ||
                    drawerUser?.email ||
                    "Loading..."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerUserId(null)}
                aria-label="Close user activity"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.08] bg-[#111114] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-white"
              >
                <XCloseIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {drawerLoading && (
                <p className="text-[12.5px] text-zinc-400">
                  Loading activity...
                </p>
              )}
              {drawerError && (
                <div className="rounded-xl border border-amber-500/25 bg-[#141210] px-3.5 py-2.5 text-[12px] text-amber-200">
                  {drawerError}
                </div>
              )}
              {drawerActivity && (
                <>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-3">
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                        New
                      </p>
                      <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums text-white">
                        {drawerActivity.pipeline.new}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-3">
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                        Replied
                      </p>
                      <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums text-white">
                        {drawerActivity.pipeline.replied}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-3">
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                        Won
                      </p>
                      <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums text-white">
                        {drawerActivity.pipeline.won}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#111114] px-3.5 py-2.5 text-[12px]">
                    <span className="text-zinc-400">Active monitors</span>
                    <span className="font-mono tabular-nums text-white">
                      {drawerActivity.activeMonitors}
                    </span>
                  </div>

                  <div>
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
                      Recent Scanned Domains
                    </p>
                    {drawerActivity.scans.length === 0 ? (
                      <p className="mt-2 text-[12px] text-zinc-500">
                        No scans recorded.
                      </p>
                    ) : (
                      <ul className="mt-2 divide-y divide-white/[0.05] rounded-xl border border-white/[0.08] bg-[#111114]">
                        {drawerActivity.scans.map((scan) => (
                          <li
                            key={scan.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                          >
                            <span className="truncate font-mono text-[11.5px] text-zinc-200">
                              {scan.host}
                            </span>
                            <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-zinc-500">
                              {formatDateTime(scan.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
                      Recent Contact Research
                    </p>
                    {drawerActivity.dossiers.length === 0 ? (
                      <p className="mt-2 text-[12px] text-zinc-500">
                        No research lookups recorded.
                      </p>
                    ) : (
                      <ul className="mt-2 divide-y divide-white/[0.05] rounded-xl border border-white/[0.08] bg-[#111114]">
                        {drawerActivity.dossiers.map((dossier) => (
                          <li
                            key={dossier.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[12px] text-zinc-200">
                                {dossier.fullName ||
                                  dossier.inputQuery ||
                                  "Untitled"}
                              </p>
                              {dossier.companyName && (
                                <p className="truncate text-[10.5px] text-zinc-500">
                                  {dossier.companyName}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-zinc-500">
                              {formatDateTime(dossier.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
                      Recent Visits
                    </p>
                    {!drawerActivity.telemetryReady ? (
                      <p className="mt-2 text-[12px] text-amber-200/80">
                        Visit telemetry table is not ready yet.
                      </p>
                    ) : drawerActivity.visits.length === 0 ? (
                      <p className="mt-2 text-[12px] text-zinc-500">
                        No tracked visits.
                      </p>
                    ) : (
                      <ul className="mt-2 divide-y divide-white/[0.05] rounded-xl border border-white/[0.08] bg-[#111114]">
                        {drawerActivity.visits.map((visit, index) => (
                          <li key={`${visit.createdAt}-${index}`} className="px-3.5 py-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <span className="truncate font-mono text-[11.5px] text-zinc-200">
                                {visit.path}
                              </span>
                              <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-zinc-500">
                                {formatDurationShort(visit.durationMs)}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[10.5px] text-zinc-500">
                              {[
                                visit.city && visit.country
                                  ? `${visit.city}, ${visit.country}`
                                  : visit.country || visit.city,
                                visit.referrerHost || "Direct",
                                [visit.deviceType, visit.os, visit.browser]
                                  .filter(Boolean)
                                  .join(" · "),
                              ]
                                .filter(Boolean)
                                .join(" — ")}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
