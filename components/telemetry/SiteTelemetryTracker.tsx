"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const SESSION_KEY = "fl_visit_sid";
const HEARTBEAT_MS = 30_000;
const IGNORED_PREFIXES = ["/admin", "/status", "/api/", "/_next/"];

interface VisitState {
  visitId: string | null;
  sessionId: string;
  path: string | null;
  startedAt: number;
  visibleSince: number | null;
  accumulatedMs: number;
  maxScrollPct: number;
  sentInitial: boolean;
}

function createSessionId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

function getSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const next = createSessionId();
    window.sessionStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return createSessionId();
  }
}

function isIgnoredPath(path: string): boolean {
  const lower = path.toLowerCase();
  return IGNORED_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(prefix)
  );
}

function computeScrollPct(): number {
  const doc = document.documentElement;
  const scrollTop = window.scrollY || doc.scrollTop || 0;
  const viewport = window.innerHeight || doc.clientHeight || 1;
  const fullHeight = Math.max(doc.scrollHeight, document.body.scrollHeight, viewport);
  const scrollable = Math.max(1, fullHeight - viewport);
  const pct = Math.round((scrollTop / scrollable) * 100);
  return Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
}

function sendPing(state: VisitState) {
  if (!state.visitId) return;
  const durationMs = Math.round(
    state.accumulatedMs +
      (state.visibleSince !== null ? Date.now() - state.visibleSince : 0)
  );
  const body = JSON.stringify({
    visitId: state.visitId,
    sessionId: state.sessionId,
    durationMs: Math.max(0, Math.min(14_400_000, durationMs)),
    maxScrollPct: Math.max(0, Math.min(100, state.maxScrollPct)),
  });
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/telemetry/ping", blob)) return;
    }
  } catch {
    // fall through to fetch
  }
  try {
    void fetch("/api/telemetry/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}

export function SiteTelemetryTracker() {
  const pathname = usePathname();
  const stateRef = useRef<VisitState | null>(null);

  useEffect(() => {
    const state: VisitState = {
      visitId: null,
      sessionId: getSessionId(),
      path: null,
      startedAt: Date.now(),
      visibleSince: document.visibilityState === "visible" ? Date.now() : null,
      accumulatedMs: 0,
      maxScrollPct: 0,
      sentInitial: false,
    };
    stateRef.current = state;

    const flush = () => {
      if (state.visibleSince !== null) {
        state.accumulatedMs += Date.now() - state.visibleSince;
        state.visibleSince = null;
      }
      sendPing(state);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flush();
      } else if (state.visibleSince === null) {
        state.visibleSince = Date.now();
      }
    };

    const handlePageHide = () => {
      flush();
    };

    const handleScroll = () => {
      const pct = computeScrollPct();
      if (pct > state.maxScrollPct) {
        state.maxScrollPct = pct;
      }
    };

    const handlePopState = () => {
      // Path changes are handled via usePathname effect
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("popstate", handlePopState);

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState !== "visible" || !state.visitId) return;
      sendPing(state);
    }, HEARTBEAT_MS);

    return () => {
      flush();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("popstate", handlePopState);
      window.clearInterval(heartbeat);
      stateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    if (isIgnoredPath(pathname || "/")) {
      if (state.visitId) {
        if (state.visibleSince !== null) {
          state.accumulatedMs += Date.now() - state.visibleSince;
          state.visibleSince = null;
        }
        sendPing(state);
      }
      state.visitId = null;
      state.path = null;
      state.accumulatedMs = 0;
      state.maxScrollPct = 0;
      state.sentInitial = false;
      state.startedAt = Date.now();
      return;
    }

    if (state.visitId) {
      if (state.visibleSince !== null) {
        state.accumulatedMs += Date.now() - state.visibleSince;
        state.visibleSince = null;
      }
      sendPing(state);
    }

    state.visitId = null;
    state.path = pathname;
    state.accumulatedMs = 0;
    state.maxScrollPct = computeScrollPct();
    state.startedAt = Date.now();
    state.visibleSince =
      document.visibilityState === "visible" ? Date.now() : null;

    const search = window.location.search;
    const params = new URLSearchParams(search);
    const referrer = state.sentInitial ? null : document.referrer || null;
    state.sentInitial = true;

    const body = {
      sessionId: state.sessionId,
      path: pathname || "/",
      referrer,
      utmSource: params.get("utm_source"),
      utmMedium: params.get("utm_medium"),
      utmCampaign: params.get("utm_campaign"),
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
    };

    void (async () => {
      try {
        const response = await fetch("/api/telemetry/visit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          keepalive: true,
        });
        if (!response.ok) return;
        const data = (await response.json()) as { visitId?: string | null };
        if (stateRef.current === state && data.visitId) {
          state.visitId = data.visitId;
        }
      } catch {
        // Non-blocking telemetry
      }
    })();
  }, [pathname]);

  return null;
}
