import Link from "next/link";
import {
  ArrowRightIcon,
  FindLeadsMark,
} from "@/components/icons/PlatformIcons";

export default function NotFound() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#09090B] px-4 py-16 text-[#FAFAFA]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 58% 40% at 50% 25%, rgba(16, 185, 129, 0.09), transparent 72%)",
        }}
      />

      <svg
        aria-hidden="true"
        viewBox="0 0 600 420"
        fill="none"
        className="pointer-events-none absolute top-1/2 left-1/2 h-[420px] w-[600px] -translate-x-1/2 -translate-y-1/2 opacity-65 select-none"
      >
        <g stroke="rgba(255, 255, 255, 0.06)" strokeWidth="1">
          <circle cx="300" cy="210" r="95" />
          <circle cx="300" cy="210" r="165" />
          <circle cx="300" cy="210" r="235" strokeDasharray="3 7" />
        </g>
        <g stroke="rgba(255, 255, 255, 0.045)" strokeWidth="1">
          <line x1="40" y1="210" x2="560" y2="210" />
          <line x1="300" y1="15" x2="300" y2="405" />
        </g>
      </svg>

      <div className="relative z-10 flex max-w-[440px] flex-col items-center text-center">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
        >
          <FindLeadsMark className="h-7 w-7" />
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
            FindLeads
            <span className="font-mono font-normal text-zinc-500">.dev</span>
          </span>
        </Link>

        <p className="mt-8 font-mono text-xs uppercase tracking-[0.18em] text-zinc-500">
          404
        </p>

        <h1 className="fl-heading-group mt-2 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
          <span className="fl-silver-text">Page not found</span>
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-zinc-400">
          This signal doesn&apos;t exist or has moved. Head back to search live
          buyer conversations across 8 communities.
        </p>

        <Link
          href="/"
          className="group/back fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] mt-7 inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold text-[#04120C] hover:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:text-[13px]"
        >
          <span>Back to FindLeads</span>
          <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/back:translate-x-1" />
        </Link>
      </div>
    </div>
  );
}
