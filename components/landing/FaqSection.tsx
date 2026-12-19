"use client";

import { useState } from "react";
import { ScrollReveal } from "@/components/hero/ScrollReveal";

const FAQ_ITEMS = [
  {
    id: "account-safety",
    question: "Will this get my Reddit or X account banned?",
    answer:
      "No. We never auto-post or run bots. You review every reply and post it yourself.",
  },
  {
    id: "email-accuracy",
    question: "Are the emails real or guessed?",
    answer:
      "Every email is checked live before you see it. We never guess work emails for freelancer profiles.",
  },
  {
    id: "vs-alternatives",
    question: "How is this different from Reddit-only tools?",
    answer:
      "We scan 8 communities — not just Reddit — and include verified email lookup and 24/7 alerts in one $29/mo plan.",
  },
  {
    id: "api-keys",
    question: "Do I need my own AI API keys?",
    answer:
      "No. Opus 5.5, Gemini 4, GPT-6.2, and live Google Search are already built in.",
  },
  {
    id: "billing",
    question: "Can I try it free and cancel anytime?",
    answer:
      "Yes. Run a free scan right here with no signup, and cancel Pro in one click anytime.",
  },
] as const;

export function FaqSection() {
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0].id);

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 py-14 sm:px-6 sm:py-16"
    >
      <ScrollReveal>
        <div className="mx-auto grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-400/90">
              03 / Questions
            </p>
            <h2
              id="faq-heading"
              className="fl-silver-text mt-2.5 text-[28px] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-[36px]"
            >
              Straight answers before you start.
            </h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-zinc-400">
              Quick answers on safety, accuracy, and billing.
            </p>
          </div>

          <div className="divide-y divide-white/[0.07] border-y border-white/[0.07] lg:col-span-8">
            {FAQ_ITEMS.map((item) => {
              const isOpen = openId === item.id;
              return (
                <div key={item.id}>
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`faq-panel-${item.id}`}
                      id={`faq-trigger-${item.id}`}
                      onClick={() =>
                        setOpenId((prev) => (prev === item.id ? "" : item.id))
                      }
                      className="flex w-full cursor-pointer items-center justify-between gap-4 py-4 text-left text-[15px] font-medium text-zinc-100 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                    >
                      <span>{item.question}</span>
                      <span
                        aria-hidden="true"
                        className="shrink-0 font-mono text-[18px] leading-none text-zinc-400"
                      >
                        {isOpen ? "\u00d7" : "+"}
                      </span>
                    </button>
                  </h3>
                  {isOpen && (
                    <div
                      id={`faq-panel-${item.id}`}
                      role="region"
                      aria-labelledby={`faq-trigger-${item.id}`}
                      className="pb-5 pr-8 text-[13.5px] leading-[1.65] text-zinc-400"
                    >
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
