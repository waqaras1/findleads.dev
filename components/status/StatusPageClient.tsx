"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRightIcon,
  ExternalLinkIcon,
  LockIcon,
  RefreshIcon,
} from "@/components/icons/PlatformIcons";

type ServiceStatus =
  | "operational"
  | "configured"
  | "degraded"
  | "down"
  | "unconfigured";

type ServiceCategory =
  | "Core Infrastructure"
  | "Frontier AI Models"
  | "Search & Email Spine"
  | "Community Connectors";

interface StatusService {
  id: string;
  name: string;
  category: ServiceCategory;
  role: string;
  tier: "free" | "metered";
  status: ServiceStatus;
  latencyMs: number | null;
  detail: string;
  checkedAt: string;
}

interface StatusResponse {
  overall: "operational" | "degraded" | "down";
  runtime: {
    uptimeSec: number;
    heapUsedMb: number;
    nodeVersion: string;
    env: string;
  };
  checkedAt: string;
  summary: {
    operational: number;
    configured: number;
    degraded: number;
    down: number;
    unconfigured: number;
  };
  services: StatusService[];
}

const CATEGORY_ORDER: ServiceCategory[] = [
  "Core Infrastructure",
  "Frontier AI Models",
  "Search & Email Spine",
  "Community Connectors",
];

function formatUptime(totalSec: number): string {
  if (totalSec < 60) return `${totalSec}s`;
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function formatCheckedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--:--";
  return date.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function StatusDot({ status }: { status: ServiceStatus }) {
  if (status === "operational") {
    return <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />;
  }
  if (status === "configured") {
    return (
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full border border-[#10B981]/70 bg-[#10B981]/20"
      />
    );
  }
  if (status === "degraded") {
    return <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />;
  }
  if (status === "down") {
    return <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#EF4444]" />;
  }
  return <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-zinc-600" />;
}

function statusLabel(status: ServiceStatus): string {
  switch (status) {
    case "operational":
      return "Operational";
    case "configured":
      return "Configured";
    case "degraded":
      return "Degraded";
    case "down":
      return "Down";
    case "unconfigured":
      return "Unconfigured";
  }
}

function PinLockView({
  onUnlocked,
}: {
  onUnlocked: () => void;
}) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    inputsRef.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const submitPin = useCallback(
    async (pin: string) => {
      if (submitting || cooldown > 0) return;
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch("/api/status/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          error?: string;
          retryAfterSec?: number;
        };
        if (res.ok && data.authenticated) {
          onUnlocked();
          return;
        }
        setDigits(["", "", "", ""]);
        inputsRef.current[0]?.focus();
        if (res.status === 429) {
          setCooldown(data.retryAfterSec ?? 60);
          setError(
            `Too many attempts. Retry in ${data.retryAfterSec ?? 60}s.`
          );
        } else {
          setError(data.error || "Incorrect PIN.");
        }
      } catch {
        setError("Unable to verify PIN. Try again.");
        setDigits(["", "", "", ""]);
      } finally {
        setSubmitting(false);
      }
    },
    [cooldown, onUnlocked, submitting]
  );

  const updateDigit = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }
    if (clean.length > 1) {
      const pasted = clean.slice(0, 4).split("");
      const next = ["", "", "", ""];
      pasted.forEach((d, i) => {
        next[i] = d;
      });
      setDigits(next);
      if (pasted.length === 4) {
        void submitPin(pasted.join(""));
      } else {
        inputsRef.current[pasted.length]?.focus();
      }
      return;
    }
    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      const joined = next.join("");
      if (next.every((d) => d !== "")) {
        void submitPin(joined);
      } else if (index < 3) {
        inputsRef.current[index + 1]?.focus();
      }
      return next;
    });
  };

  const handleKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === "Backspace") {
      if (digits[index]) {
        setDigits((prev) => {
          const next = [...prev];
          next[index] = "";
          return next;
        });
      } else if (index > 0) {
        inputsRef.current[index - 1]?.focus();
        setDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 3) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#070709] px-5 py-12 text-zinc-100">
      <div className="w-full max-w-[360px]">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0C0C10] p-7 shadow-[0_24px_70px_-30px_rgba(0,0,0,0.9)]">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="text-[14px] font-semibold tracking-[-0.02em] text-white transition-colors hover:text-emerald-300"
            >
              FindLeads.dev
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#101015] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-400">
              <LockIcon className="h-3 w-3" />
              System Status
            </span>
          </div>

          <h1 className="mt-6 text-[20px] font-semibold tracking-[-0.03em] text-white">
            Enter status PIN
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">
            Internal diagnostics for live services and runtime health.
          </p>

          <div className="mt-6 flex items-center justify-between gap-2">
            {[0, 1, 2, 3].map((index) => (
              <input
                key={index}
                ref={(el) => {
                  inputsRef.current[index] = el;
                }}
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={1}
                value={digits[index]}
                disabled={submitting || cooldown > 0}
                aria-label={`PIN digit ${index + 1}`}
                onChange={(e) => updateDigit(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                className="h-14 w-14 rounded-xl border border-white/[0.10] bg-[#101015] text-center font-mono text-[20px] font-semibold text-white outline-none transition-colors focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50"
              />
            ))}
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-[#EF4444]/20 bg-[#EF4444]/10 px-3 py-2 text-[12px] text-[#FCA5A5]"
            >
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={submitting || cooldown > 0 || digits.some((d) => !d)}
            onClick={() => void submitPin(digits.join(""))}
            className="mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-[13px] font-semibold text-[#04120C] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>{submitting ? "Verifying..." : "Unlock"}</span>
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </main>
  );
}

export function StatusPageClient({
  initiallyAuthenticated,
}: {
  initiallyAuthenticated: boolean;
}) {
  const [authenticated, setAuthenticated] = useState(initiallyAuthenticated);
  const [data, setData] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [deepLoading, setDeepLoading] = useState(false);
  const [rowProbingId, setRowProbingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(
    async (mode: "standard" | "deep" = "standard") => {
      if (mode === "deep") setDeepLoading(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          mode === "deep" ? "/api/status?mode=deep" : "/api/status",
          { cache: "no-store" }
        );
        if (res.status === 401) {
          setAuthenticated(false);
          return;
        }
        if (!res.ok) throw new Error("Status request failed");
        const payload = (await res.json()) as StatusResponse;
        setData(payload);
      } catch {
        setError("Unable to load status. Try refreshing.");
      } finally {
        setLoading(false);
        setDeepLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!authenticated || data) return;
    const timer = window.setTimeout(() => {
      void loadStatus("standard");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authenticated, data, loadStatus]);

  const handleLock = async () => {
    try {
      await fetch("/api/status/auth", { method: "DELETE" });
    } catch {
      // ignore
    }
    setAuthenticated(false);
    setData(null);
  };

  const handleRowTest = async (serviceId: string) => {
    setRowProbingId(serviceId);
    try {
      const res = await fetch(
        `/api/status/probe?service=${encodeURIComponent(serviceId)}&mode=deep`,
        { cache: "no-store" }
      );
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) return;
      const payload = (await res.json()) as {
        services?: StatusService[];
        overall?: "operational" | "degraded" | "down";
        checkedAt?: string;
        summary?: StatusResponse["summary"];
      };
      const updated = payload.services?.[0];
      if (!updated) return;
      setData((prev) => {
        if (!prev) return prev;
        const services = prev.services.map((s) =>
          s.id === updated.id ? updated : s
        );
        const summary = { operational: 0, configured: 0, degraded: 0, down: 0, unconfigured: 0 };
        for (const s of services) summary[s.status] += 1;
        return {
          ...prev,
          services,
          summary,
          overall:
            services.some((s) => s.status === "down")
              ? "down"
              : services.some((s) => s.status === "degraded")
                ? "degraded"
                : "operational",
          checkedAt: payload.checkedAt ?? prev.checkedAt,
        };
      });
    } finally {
      setRowProbingId(null);
    }
  };

  const groupedServices = useMemo(() => {
    const map = new Map<ServiceCategory, StatusService[]>();
    for (const category of CATEGORY_ORDER) map.set(category, []);
    for (const service of data?.services ?? []) {
      const list = map.get(service.category);
      if (list) list.push(service);
    }
    return map;
  }, [data?.services]);

  if (!authenticated) {
    return <PinLockView onUnlocked={() => setAuthenticated(true)} />;
  }

  const overall = data?.overall ?? "operational";
  const overallText =
    overall === "down"
      ? "Service Disruption"
      : overall === "degraded"
        ? "Some Services Degraded"
        : "All Systems Operational";
  const overallDot =
    overall === "down"
      ? "bg-[#EF4444]"
      : overall === "degraded"
        ? "bg-[#F59E0B]"
        : "bg-[#10B981]";

  return (
    <main className="min-h-[100dvh] bg-[#070709] text-zinc-100">
      <div className="mx-auto max-w-[820px] px-5 py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-[15px] font-semibold tracking-[-0.02em] text-white transition-colors hover:text-emerald-300"
            >
              FindLeads.dev
            </Link>
            <span className="rounded-full border border-white/[0.08] bg-[#0C0C10] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-400">
              System Status
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadStatus("standard")}
              disabled={loading || deepLoading}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0C0C10] px-3 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.18] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>{loading ? "Refreshing..." : "Refresh"}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadStatus("deep")}
              disabled={deepLoading || loading}
              title="Runs minimal live probes on metered APIs. Uses real credits."
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-1.5 text-[12px] font-medium text-[#FBBF24] transition-colors hover:border-[#F59E0B]/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>{deepLoading ? "Testing..." : "Test Metered"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLock()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0C0C10] px-3 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.18] hover:text-white"
            >
              <LockIcon className="h-3.5 w-3.5" />
              <span>Lock</span>
            </button>
          </div>
        </div>

        <section className="mt-6 rounded-2xl border border-white/[0.08] bg-[#0C0C10] px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${overallDot} opacity-40`} />
                <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${overallDot}`} />
              </span>
              <h1 className="text-[18px] font-semibold tracking-[-0.02em] text-white">
                {overallText}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums text-zinc-400">
              <span>Uptime {data ? formatUptime(data.runtime.uptimeSec) : "—"}</span>
              <span>Heap {data ? `${data.runtime.heapUsedMb} MB` : "—"}</span>
              <span>Checked {data ? formatCheckedAt(data.checkedAt) : "—"}</span>
            </div>
          </div>
          {data && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11.5px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <StatusDot status="operational" />
                {data.summary.operational} operational
              </span>
              <span className="inline-flex items-center gap-1.5">
                <StatusDot status="configured" />
                {data.summary.configured} configured
              </span>
              <span className="inline-flex items-center gap-1.5">
                <StatusDot status="degraded" />
                {data.summary.degraded} degraded
              </span>
              <span className="inline-flex items-center gap-1.5">
                <StatusDot status="down" />
                {data.summary.down} down
              </span>
              <span className="inline-flex items-center gap-1.5">
                <StatusDot status="unconfigured" />
                {data.summary.unconfigured} unconfigured
              </span>
            </div>
          )}
          {error && (
            <p className="mt-3 text-[12px] text-[#FCA5A5]">{error}</p>
          )}
        </section>

        {!data && loading && (
          <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#0C0C10] p-6 text-center text-[13px] text-zinc-400">
            Running status checks...
          </div>
        )}

        {data && (
          <div className="mt-8 space-y-7">
            {CATEGORY_ORDER.map((category) => {
              const services = groupedServices.get(category) ?? [];
              if (services.length === 0) return null;
              return (
                <section key={category}>
                  <h2 className="mb-2 px-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-zinc-500">
                    {category}
                  </h2>
                  <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#0C0C10]">
                    {services.map((service) => (
                      <div
                        key={service.id}
                        className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.02]"
                      >
                        <StatusDot status={service.status} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13.5px] font-medium text-zinc-100">
                              {service.name}
                            </span>
                            <span className="text-[11.5px] text-zinc-500">
                              {service.role}
                            </span>
                            {service.tier === "metered" && (
                              <span className="rounded border border-white/[0.07] bg-[#101015] px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-zinc-500">
                                Metered
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="text-[11.5px] text-zinc-400">
                              {service.detail}
                            </span>
                            <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-zinc-500">
                              {statusLabel(service.status)}
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <span className="hidden font-mono text-[11px] tabular-nums text-zinc-400 sm:inline">
                            {service.latencyMs !== null ? `${service.latencyMs}ms` : "—"}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRowTest(service.id)}
                            disabled={rowProbingId === service.id}
                            className="cursor-pointer rounded-md border border-white/[0.08] px-2 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:border-white/[0.20] hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {rowProbingId === service.id ? "Testing" : "Test"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        <footer className="mt-10 flex items-center justify-between border-t border-white/[0.06] pt-4 text-[11px] text-zinc-500">
          <span>FindLeads.dev internal status</span>
          <Link
            href="/"
            className="inline-flex items-center gap-1 transition-colors hover:text-zinc-300"
          >
            Back to app
            <ExternalLinkIcon className="h-3 w-3" />
          </Link>
        </footer>
      </div>
    </main>
  );
}
