"use client";

import { useRef, useState } from "react";
import { Navbar } from "@/components/hero/Navbar";
import { HeroRadarArt } from "@/components/hero/HeroRadarArt";
import {
  HeroSection,
  normalizeProductUrl,
  type ParsedProductUrl,
} from "@/components/hero/HeroSection";
import {
  PeekingRadarFrame,
  type RadarStatus,
} from "@/components/hero/PeekingRadarFrame";
import type { ScanResponse, UnlockedPublicLead } from "@/lib/radar/types";

export function LandingShell() {
  const [urlInput, setUrlInput] = useState("");
  const [activeScan, setActiveScan] = useState<ParsedProductUrl | null>(null);
  const [scanStatus, setScanStatus] = useState<RadarStatus>("idle");
  const [scanStartedAt, setScanStartedAt] = useState<number | null>(null);
  const [scanData, setScanData] = useState<ScanResponse | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [selectedReplyLead, setSelectedReplyLead] =
    useState<UnlockedPublicLead | null>(null);
  const [upgradeBannerVisible, setUpgradeBannerVisible] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const runLiveScan = async (
    parsed: ParsedProductUrl,
    options?: { bypassCache?: boolean }
  ) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setActiveScan(parsed);
    setScanStartedAt(Date.now());
    setScanStatus("scanning");
    setScanError(null);
    setSelectedReplyLead(null);
    setUpgradeBannerVisible(false);

    const radarEl = document.getElementById("radar");
    if (radarEl) {
      const prefersReduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      radarEl.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "start",
      });
    }

    try {
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          url: parsed.normalizedUrl,
          bypassCache: options?.bypassCache === true,
        }),
      });

      const payload = (await response.json()) as ScanResponse & {
        error?: string;
      };

      if (controller.signal.aborted) return;

      if (!response.ok) {
        setScanError(
          payload.error ?? "Unable to complete live scan. Please try again."
        );
        setScanStatus("error");
        return;
      }

      setScanData(payload);
      setScanStatus("loaded");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setScanError("Network error while scanning. Please try again.");
      setScanStatus("error");
    }
  };

  const handleStartScan = (parsed: ParsedProductUrl) => {
    void runLiveScan(parsed);
  };

  const handleRescan = () => {
    if (!activeScan) return;
    void runLiveScan(activeScan, { bypassCache: true });
  };

  const handleQuickPreset = (rawUrl: string) => {
    const parsed = normalizeProductUrl(rawUrl);
    if (!parsed.ok) return;
    setUrlInput(parsed.data.host);
    void runLiveScan(parsed.data);
  };

  const handleFocusCommandBar = () => {
    inputRef.current?.focus();
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA]">
      <Navbar />
      <main className="relative overflow-hidden">
        <HeroRadarArt />
        <HeroSection
          urlInput={urlInput}
          onUrlInputChange={setUrlInput}
          onStartScan={handleStartScan}
          inputRef={inputRef}
        />
        <PeekingRadarFrame
          status={scanStatus}
          scanStartedAt={scanStartedAt}
          activeHost={activeScan?.host ?? null}
          scanData={scanData}
          errorMessage={scanError}
          selectedReplyLeadId={selectedReplyLead?.id ?? null}
          upgradeBannerVisible={upgradeBannerVisible}
          onFocusCommandBar={handleFocusCommandBar}
          onRescan={handleRescan}
          onQuickPreset={handleQuickPreset}
          onSelectLeadForReply={(lead) => setSelectedReplyLead(lead)}
          onOpenUpgrade={() => setUpgradeBannerVisible(true)}
        />
      </main>
    </div>
  );
}
