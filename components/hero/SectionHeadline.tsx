import type { ReactNode } from "react";

interface SectionHeadlineProps {
  id?: string;
  children: ReactNode;
  className?: string;
}

export function MetallicText({ children }: { children: ReactNode }) {
  return (
    <span className="bg-gradient-to-b from-white via-white to-zinc-400 bg-clip-text text-transparent">
      {children}
    </span>
  );
}

export function SectionHeadline({
  id,
  children,
  className = "",
}: SectionHeadlineProps) {
  return (
    <h2
      id={id}
      className={`mx-auto max-w-[760px] text-balance pb-1 text-center text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] text-white sm:text-[40px] lg:text-[44px] ${className}`.trim()}
    >
      {children}
    </h2>
  );
}
