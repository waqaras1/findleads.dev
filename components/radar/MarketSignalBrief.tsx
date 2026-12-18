"use client";

import { useState } from "react";
import type { MarketBrief } from "@/lib/radar/types";

interface MarketSignalBriefProps {
  brief: MarketBrief;
  activePainId: string | null;
  onSelectPainId: (painId: string | null) => void;
}

export function MarketSignalBrief({
  brief,
  activePainId,
  onSelectPainId,
}: MarketSignalBriefProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="border-b border-white/[0.06] bg-[#0B0B0E]/80 px-4 py-3 sm:px-6">
      <div className="rounded-xl border border-white/[0.08] bg-[#101014] px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
            <span className="font-medium uppercase tracking-[0.12em] text-zinc-400">
              Market Signal Brief
            </span>
            <span className="text-zinc-700" aria-hidden="true">
              ·
            </span>
            <span className="text-zinc-400">
              Top cluster:{" "}
              <span className="font-mono text-zinc-200">
                {brief.topCommunity}
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="cursor-pointer text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-200"
          >
            {collapsed ? "Show" : "Hide"}
          </button>
        </div>

        {!collapsed && (
          <div className="mt-2.5 space-y-3">
            <p className="text-[13px] leading-relaxed text-zinc-300">
              {brief.switchingCatalyst}
            </p>

            {brief.topPains.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {brief.topPains.map((pain) => {
                  const isActive = activePainId === pain.id;
                  const canFilter = pain.leadIds.length > 0;
                  return (
                    <button
                      key={pain.id}
                      type="button"
                      disabled={!canFilter}
                      aria-pressed={isActive}
                      onClick={() =>
                        onSelectPainId(isActive ? null : pain.id)
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors disabled:cursor-default disabled:opacity-65 ${
                        canFilter ? "cursor-pointer" : ""
                      } ${
                        isActive
                          ? "border-white/[0.24] bg-white/[0.08] text-white"
                          : "border-white/[0.10] bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <span>{pain.label}</span>
                      <span className="font-mono text-[10.5px] tabular-nums text-zinc-400">
                        {pain.count}
                      </span>
                    </button>
                  );
                })}

                {activePainId && (
                  <button
                    type="button"
                    onClick={() => onSelectPainId(null)}
                    className="ml-1 cursor-pointer text-[11px] font-medium text-zinc-400 transition-colors hover:text-white"
                  >
                    Clear filter
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
