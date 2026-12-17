"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FindLeadsMark } from "@/components/icons/PlatformIcons";

const NAV_LINKS = [
  { label: "Live Radar", href: "#radar" },
  { label: "Reply Studio", href: "#reply-studio" },
  { label: "Pricing", href: "#pricing" },
] as const;

export function Navbar() {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const syncScroll = () => {
      setIsScrolled(window.scrollY > 12);
    };

    syncScroll();
    window.addEventListener("scroll", syncScroll, { passive: true });
    return () => window.removeEventListener("scroll", syncScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 h-16 border-b transition-[background-color,border-color,backdrop-filter] duration-200 ${
        isScrolled
          ? "border-white/[0.07] bg-[#09090B]/85 backdrop-blur-xl"
          : "border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-full max-w-[1120px] items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
        >
          <FindLeadsMark className="h-6 w-6 shrink-0" />
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
            FindLeads
            <span className="font-mono font-normal text-zinc-500">.dev</span>
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-7 md:flex"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-[13px] font-medium text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:text-white"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <a
            href="#"
            className="px-2.5 py-1.5 text-[13px] font-medium text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:text-white"
          >
            Sign in
          </a>

          <a
            href="#pricing"
            className="group/pro fl-sweep [--sweep-bg:#10B981] inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#141418] px-3.5 py-1.5 text-[12.5px] font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-emerald-400 hover:text-[#04120C] focus-visible:border-emerald-400 focus-visible:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          >
            <span
              className="h-1.5 w-1.5 rounded-full bg-[#10B981] transition-colors duration-300 group-hover/pro:bg-[#04120C] group-focus-visible/pro:bg-[#04120C]"
              aria-hidden="true"
            />
            <span>Pro</span>
            <span
              className="text-zinc-600 transition-colors duration-300 group-hover/pro:text-[#04120C] group-focus-visible/pro:text-[#04120C]"
              aria-hidden="true"
            >
              |
            </span>
            <span className="font-mono text-emerald-400 transition-colors duration-300 group-hover/pro:text-[#04120C] group-focus-visible/pro:text-[#04120C]">
              $29/mo
            </span>
          </a>
        </div>
      </div>
    </header>
  );
}
