"use client";

import { useRef, useState } from "react";
import { Navbar } from "@/components/hero/Navbar";
import { HeroRadarArt } from "@/components/hero/HeroRadarArt";
import {
  HeroSection,
  type ParsedProductUrl,
} from "@/components/hero/HeroSection";
import { PeekingRadarFrame } from "@/components/hero/PeekingRadarFrame";

export function LandingShell() {
  const [urlInput, setUrlInput] = useState("");
  const [activeScan, setActiveScan] = useState<ParsedProductUrl | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleStartScan = (parsed: ParsedProductUrl) => {
    setActiveScan(parsed);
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
          activeHost={activeScan?.host ?? null}
          isScanningPreview={activeScan !== null}
          onFocusCommandBar={handleFocusCommandBar}
        />
      </main>
    </div>
  );
}
