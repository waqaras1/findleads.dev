"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

export interface SquircleItem {
  id: string;
  label: string;
  surfaceClass?: string;
  render: () => ReactNode;
}

interface InlinePlatformSquircleProps {
  items: SquircleItem[];
  tilt: "left" | "right";
  intervalMs?: number;
  initialDelayMs?: number;
}

const DEFAULT_SURFACE_CLASS =
  "bg-white ring-1 ring-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_24px_-6px_rgba(0,0,0,0.75)]";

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
    tilt === "left"
      ? "-rotate-3 hover:rotate-0 group-hover/h1:rotate-0 group-hover/h1:scale-[1.03]"
      : "rotate-3 hover:rotate-0 group-hover/h1:rotate-0 group-hover/h1:scale-[1.03]";

  const activeSurfaceClass =
    items[activeIndex]?.surfaceClass ?? DEFAULT_SURFACE_CLASS;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center align-middle relative -top-[0.06em] mx-1.5 sm:mx-2.5 h-[0.76em] w-[0.76em] rounded-[0.23em] select-none transition-[transform,background-color,box-shadow] duration-[280ms] ease-out ${activeSurfaceClass} ${tiltClasses}`}
    >
      <span className="relative flex h-full w-full items-center justify-center">
        {items.map((item, idx) => {
          const isActive = idx === activeIndex;
          return (
            <span
              key={item.id}
              title={item.label}
              className={`absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-[280ms] ease-out ${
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
