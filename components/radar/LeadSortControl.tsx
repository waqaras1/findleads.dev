"use client";

import {
  LEAD_SORT_OPTIONS,
  type LeadSortMode,
} from "@/lib/radar/sort";

interface LeadSortControlProps {
  value: LeadSortMode;
  onChange: (next: LeadSortMode) => void;
}

export function LeadSortControl({ value, onChange }: LeadSortControlProps) {
  return (
    <div
      role="group"
      aria-label="Sort buyer threads"
      className="inline-flex shrink-0 items-center rounded-full border border-white/[0.09] bg-[#111114] p-0.5"
    >
      {LEAD_SORT_OPTIONS.map((option) => {
        const isActive = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.id)}
            className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
              isActive
                ? "bg-white/[0.08] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
