import Link from "next/link";
import { FindLeadsMark } from "@/components/icons/PlatformIcons";

const NAV_LINKS = [
  { label: "Live Radar", href: "#radar" },
  { label: "Reply Studio", href: "#reply-studio" },
  { label: "Pricing", href: "#pricing" },
] as const;

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 h-16 border-b border-white/[0.06] bg-[#09090B]/80 backdrop-blur-xl">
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
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 text-[12.5px] font-medium text-zinc-200 transition-all hover:border-emerald-500/40 hover:bg-emerald-500/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          >
            <span>Pro</span>
            <span
              className="h-3 w-px bg-white/[0.14]"
              aria-hidden="true"
            />
            <span className="font-mono text-emerald-400">$29/mo</span>
          </a>
        </div>
      </div>
    </header>
  );
}
