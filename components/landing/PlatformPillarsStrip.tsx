import { ScrollReveal } from "@/components/hero/ScrollReveal";
import { BookmarkIcon } from "@/components/icons/PlatformIcons";

const PILLARS = [
  {
    id: "monitors",
    title: "24/7 Autonomous Monitors",
    description:
      "Background scans every 30 minutes across 8 communities with instant Email, Slack, and Discord digests.",
    icon: "radar" as const,
  },
  {
    id: "guardrails",
    title: "Zero-Fabrication Guardrails",
    description:
      "Live mailbox verification on real owned domains only — never guesses fake corporate emails for marketplace freelancers, with automatic homonym disambiguation.",
    icon: "shield" as const,
  },
  {
    id: "pipeline",
    title: "Pipeline CRM & Brand Voice",
    description:
      "Save high-intent buyers, attach verified contacts, track New to Replied to Won, keep safe-ratio discipline, and export to CSV.",
    icon: "bookmark" as const,
  },
] as const;

function PillarIcon({ type }: { type: "radar" | "shield" | "bookmark" }) {
  if (type === "bookmark") {
    return <BookmarkIcon className="h-4 w-4 text-[#10B981]" />;
  }
  if (type === "shield") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="h-4 w-4 text-[#10B981]"
      >
        <path d="M12 2.5 5 5.5v6.2c0 4.5 3 8.5 7 9.8 4-1.3 7-5.3 7-9.8V5.5l-7-3Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-4 w-4 text-[#10B981]"
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12 18.2 5.8" />
    </svg>
  );
}

export function PlatformPillarsStrip() {
  return (
    <section
      aria-label="Automation and trust guarantees"
      className="relative z-10 mx-auto max-w-[1040px] px-4 pt-10 pb-4 sm:px-6"
    >
      <ScrollReveal>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PILLARS.map((pillar) => (
            <div
              key={pillar.id}
              className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-5 transition-colors duration-200 hover:border-white/[0.15]"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#15151C]">
                <PillarIcon type={pillar.icon} />
              </span>
              <h3 className="mt-4 text-[14.5px] font-semibold tracking-[-0.015em] text-white">
                {pillar.title}
              </h3>
              <p className="mt-1.5 text-[13px] leading-[1.6] text-zinc-400">
                {pillar.description}
              </p>
            </div>
          ))}
        </div>
      </ScrollReveal>
    </section>
  );
}
