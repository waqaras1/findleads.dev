"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

export interface SquircleItem {
  id: string;
  label: string;
  render: () => ReactNode;
}

interface InlinePlatformSquircleProps {
  items: SquircleItem[];
  tilt: "left" | "right";
  intervalMs?: number;
  initialDelayMs?: number;
}

export function InlinePlatformSquircle({
  items,
  tilt,
  intervalMs = 3600,
  initialDelayMs = 0,
}: InlinePlatformSquircleProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    let intervalId: ReturnType<typeof setInterval> | undefined;
    const timeoutId = setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
      intervalId = setInterval(() => {
        setActiveIndex((prev) => (prev + 1) % items.length);
      }, intervalMs);
    }, initialDelayMs);

    const handleMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        clearTimeout(timeoutId);
        if (intervalId) clearInterval(intervalId);
        setActiveIndex(0);
      }
    };

    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
      motionQuery.removeEventListener("change", handleMotionChange);
    };
  }, [initialDelayMs, intervalMs, items.length]);

  const tiltClasses =
    tilt === "left" ? "-rotate-3 hover:rotate-0" : "rotate-3 hover:rotate-0";

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center align-middle relative -top-[0.06em] mx-1.5 sm:mx-2.5 h-[0.80em] w-[0.80em] rounded-[0.24em] bg-white ring-1 ring-white/90 shadow-[0_12px_30px_-6px_rgba(16,185,129,0.28),0_4px_12px_rgba(0,0,0,0.6)] select-none transition-transform duration-200 ${tiltClasses}`}
    >
      <span className="relative flex h-full w-full items-center justify-center">
        {items.map((item, idx) => {
          const isActive = idx === activeIndex;
          return (
            <span
              key={item.id}
              title={item.label}
              className={`absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-500 ease-out ${
                isActive
                  ? "scale-100 opacity-100"
                  : "pointer-events-none scale-90 opacity-0"
              }`}
            >
              <span className="flex h-[62%] w-[62%] items-center justify-center">
                {item.render()}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
