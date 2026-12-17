"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  AlertCircleIcon,
  BookmarkIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  HackerNewsIcon,
  LinkedInIcon,
  LockIcon,
  RedditIcon,
  RefreshIcon,
  ShieldCheckIcon,
  XCloseIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";
import { trackEvent } from "@/lib/analytics/posthog";
import {
  evaluateReplySafety,
  TONE_OPTIONS,
} from "@/lib/radar/reply-safety";
import type {
  Platform,
  ReplyDraftResponse,
  ReplyProfileSummary,
  ReplyTone,
  UnlockedPublicLead,
} from "@/lib/radar/types";

function renderPlatformIcon(platform: Platform): ReactNode {
  switch (platform) {
    case "reddit":
      return <RedditIcon className="h-3.5 w-3.5" />;
    case "hn":
      return <HackerNewsIcon className="h-3.5 w-3.5" />;
    case "x":
      return <XIcon tone="light" className="h-3.5 w-3.5" />;
    case "linkedin":
      return <LinkedInIcon className="h-3.5 w-3.5" />;
  }
}

interface ReplyStudioDrawerProps {
  open: boolean;
  mode: "live" | "sample";
  scanId?: string | null;
  lead: UnlockedPublicLead | null;
  profile: ReplyProfileSummary | null;
  activeTone: ReplyTone;
  draft: ReplyDraftResponse | null;
  isLoading: boolean;
  quotaBlocked: boolean;
  errorMessage: string | null;
  isPro: boolean;
  freeRepliesRemaining: number | null;
  isSavedPipeline?: boolean;
  isSavingPipeline?: boolean;
  onSelectTone: (tone: ReplyTone) => void;
  onRegenerate: () => void;
  onRetry: () => void;
  onSaveAndMarkReplied?: (replyText: string) => void;
  onClose: () => void;
  onOpenUpgrade: () => void;
}

export function ReplyStudioDrawer({
  open,
  mode,
  scanId = null,
  lead,
  profile,
  activeTone,
  draft,
  isLoading,
  quotaBlocked,
  errorMessage,
  isPro,
  freeRepliesRemaining,
  isSavedPipeline = false,
  isSavingPipeline = false,
  onSelectTone,
  onRegenerate,
  onRetry,
  onSaveAndMarkReplied,
  onClose,
  onOpenUpgrade,
}: ReplyStudioDrawerProps) {
  const [editedDrafts, setEditedDrafts] = useState<Record<string, string>>({});
  const [lockedTonePreview, setLockedTonePreview] =
    useState<ReplyTone | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [hasCopiedLeadId, setHasCopiedLeadId] = useState<string | null>(null);

  const handleClose = () => {
    setLockedTonePreview(null);
    onClose();
  };

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLockedTonePreview(null);
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open || !lead) return null;

  const productName = profile?.productName ?? "Cal.com";
  const draftStateKey = `${lead.id}:${activeTone}:${draft?.draftId ?? "none"}`;
  const editKey = `${lead.id}:${activeTone}`;
  const composerText = editedDrafts[editKey] ?? draft?.replyText ?? "";

  const liveSafety = evaluateReplySafety(
    composerText,
    lead.platform,
    productName
  );
  const failedChecks = liveSafety.checks.filter((check) => !check.passed);
  const isCopied = copiedKey === draftStateKey;

  const isFreeQuotaExhausted =
    !isPro && mode === "live" && freeRepliesRemaining === 0;

  let quotaLabel = "1 free draft";
  if (isPro) {
    quotaLabel = "Pro Unlimited";
  } else if (mode === "sample") {
    quotaLabel = "Sample Preview";
  } else if (freeRepliesRemaining === 0) {
    quotaLabel = "0/1 free left";
  }

  const handleToneClick = (toneId: ReplyTone, proOnly: boolean) => {
    if (proOnly && !isPro) {
      setLockedTonePreview(toneId);
      trackEvent("paywall_viewed", {
        scanId,
        tone: toneId,
        surface: "drawer_tone",
      });
      return;
    }
    setLockedTonePreview(null);
    onSelectTone(toneId);
  };

  const handleCopy = async () => {
    if (!composerText.trim()) return;
    try {
      await navigator.clipboard.writeText(composerText);
    } catch {
      // Clipboard fallback in restricted headless environments
      const textarea = document.createElement("textarea");
      textarea.value = composerText;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(textarea);
      }
    }
    setCopiedKey(draftStateKey);
    setHasCopiedLeadId(lead.id);
    trackEvent("reply_copied", {
      platform: lead.platform,
      tone: activeTone,
      isSample: mode === "sample",
      safetyPassed: liveSafety.passed,
    });
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === draftStateKey ? null : prev));
    }, 2200);
  };

  const handleRegenerateClick = () => {
    setEditedDrafts((prev) => {
      const next = { ...prev };
      delete next[editKey];
      return next;
    });
    setCopiedKey(null);
    onRegenerate();
  };

  const charCountExceedsX =
    lead.platform === "x" && liveSafety.charCount > 280;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        aria-hidden="true"
        onClick={handleClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-xs transition-opacity"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="reply-studio-title"
        className="relative z-10 flex h-full w-full max-w-[560px] flex-col border-l border-white/[0.09] bg-[#0D0D10] shadow-[-24px_0_80px_-20px_rgba(0,0,0,0.9)]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10B981]" />
            </span>
            <h2
              id="reply-studio-title"
              className="text-sm font-semibold tracking-[-0.01em] text-white"
            >
              Reply Studio
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] ${
                isPro
                  ? "border-emerald-500/30 bg-emerald-500/[0.10] text-emerald-300"
                  : mode === "sample"
                    ? "border-white/[0.10] bg-white/[0.04] text-zinc-400"
                    : freeRepliesRemaining === 0
                      ? "border-amber-500/30 bg-amber-500/[0.10] text-amber-300"
                      : "border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-300"
              }`}
            >
              {quotaLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Reply Studio"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1 text-[11px] font-mono text-zinc-400 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          >
            <span>Esc</span>
            <XCloseIcon className="h-3.5 w-3.5" />
          </button>
        </header>

        {mode === "sample" && (
          <div className="border-b border-white/[0.06] bg-[#111114] px-4 py-2 text-[11.5px] text-zinc-400 sm:px-5">
            Sample preview — paste your URL above to draft replies for real live buyers.
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                  {renderPlatformIcon(lead.platform)}
                </span>
                <span className="font-mono text-[11.5px] text-zinc-400">
                  {lead.community} · {lead.postedAt}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${
                    lead.score >= 8.5
                      ? "border-emerald-500/25 bg-emerald-500/[0.10] text-emerald-300"
                      : "border-amber-500/25 bg-amber-500/[0.10] text-amber-300"
                  }`}
                >
                  {lead.score.toFixed(1)}
                </span>
                <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                  {lead.intentType}
                </span>
              </div>

              {mode === "live" && lead.url && (
                <a
                  href={lead.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-emerald-300 transition-colors hover:text-emerald-200"
                >
                  <span>Open Thread</span>
                  <ExternalLinkIcon className="h-3 w-3" />
                </a>
              )}
            </div>

            <h3 className="mt-2.5 text-[13.5px] font-medium leading-[1.45] text-white">
              {lead.title}
            </h3>
            <p className="mt-1 line-clamp-2 text-xs leading-[1.55] text-zinc-400">
              {lead.snippet}
            </p>
          </div>

          <div className="space-y-2.5">
            <div
              role="tablist"
              aria-label="Reply tone"
              className="flex flex-wrap gap-1 rounded-xl border border-white/[0.08] bg-[#111114] p-1 sm:grid sm:grid-cols-3 sm:gap-1.5"
            >
              {TONE_OPTIONS.map((option) => {
                const isSelected = activeTone === option.id;
                const isLockedOption = option.proOnly && !isPro;
                const isPreviewLocked = lockedTonePreview === option.id;

                return (
                  <button
                    key={option.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleToneClick(option.id, option.proOnly)}
                    className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 sm:gap-1.5 sm:text-xs ${
                      isSelected
                        ? "border border-white/[0.12] bg-[#18181B] text-white"
                        : isPreviewLocked
                          ? "border border-amber-500/35 bg-amber-500/[0.08] text-amber-200"
                          : "border border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                    }`}
                  >
                    <span>{option.label}</span>
                    {isLockedOption && (
                      <LockIcon className="h-3 w-3 shrink-0 text-amber-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {lockedTonePreview && !isPro && (
              <div className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-[#141418] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-amber-200">
                    {
                      TONE_OPTIONS.find((item) => item.id === lockedTonePreview)
                        ?.label
                    }{" "}
                    is a Pro Reply Studio tone
                  </p>
                  <p className="text-[11.5px] text-zinc-400">
                    {
                      TONE_OPTIONS.find((item) => item.id === lockedTonePreview)
                        ?.description
                    }
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenUpgrade}
                  className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#04120C] transition-colors hover:text-[#04120C]"
                >
                  <span>Unlock Unlimited Reply Studio — $29/mo</span>
                </button>
              </div>
            )}
          </div>

          {quotaBlocked ? (
            <div className="rounded-2xl border border-amber-500/30 bg-[#111114] p-5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/[0.10] px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                <LockIcon className="h-3 w-3" />
                <span>Free Draft Limit Reached</span>
              </div>
              <h3 className="mt-3 text-base font-semibold text-white">
                You used your 1 free Reply Studio draft
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-zinc-300">
                <li className="flex items-center gap-2">
                  <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  <span>Unlimited drafts across all 3 human tones</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  <span>Unlock all remaining hidden live leads</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  <span>Save leads to your pipeline</span>
                </li>
              </ul>

              <button
                type="button"
                onClick={onOpenUpgrade}
                className="fl-sweep [--sweep-bg:#FAFAFA] mt-5 inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-colors hover:text-[#04120C]"
              >
                <span>Upgrade to Pro — $29/mo</span>
              </button>
            </div>
          ) : isLoading ? (
            <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#111114] p-4">
              <p className="font-mono text-xs text-emerald-300">
                Drafting rule-safe reply for {lead.community}...
              </p>
              <div className="space-y-2">
                <span className="block h-3.5 w-11/12 animate-pulse rounded bg-white/[0.05]" />
                <span className="block h-3.5 w-full animate-pulse rounded bg-white/[0.04]" />
                <span className="block h-3.5 w-4/5 animate-pulse rounded bg-white/[0.04]" />
                <span className="block h-3.5 w-9/12 animate-pulse rounded bg-white/[0.03]" />
              </div>
            </div>
          ) : errorMessage ? (
            <div className="rounded-xl border border-amber-500/30 bg-[#111114] p-4 text-center">
              <p className="text-xs font-medium text-amber-200">
                {errorMessage}
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="fl-sweep [--sweep-bg:#FAFAFA] mt-3 inline-flex cursor-pointer items-center rounded-full bg-[#10B981] px-4 py-1.5 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
              >
                <span>Retry Draft</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="reply-composer-textarea" className="sr-only">
                  Editable rule-safe reply draft
                </label>
                <textarea
                  id="reply-composer-textarea"
                  value={composerText}
                  onChange={(event) => {
                    const value = event.target.value;
                    setEditedDrafts((prev) => ({ ...prev, [editKey]: value }));
                    if (copiedKey === draftStateKey) setCopiedKey(null);
                  }}
                  className="min-h-[190px] w-full resize-y rounded-xl border border-white/[0.11] bg-[#09090B] p-4 text-[14px] leading-[1.65] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
                />

                <div className="mt-1.5 flex items-center justify-between gap-2 px-0.5 font-mono text-[11px]">
                  <span className="text-zinc-500">
                    {draft?.provider === "gemini"
                      ? "Gemini 2.5 Flash"
                      : draft?.provider === "openai"
                        ? "GPT-4o Mini"
                        : "Rule-Safe Studio"}
                  </span>
                  <span
                    className={
                      charCountExceedsX ? "text-amber-300" : "text-zinc-400"
                    }
                  >
                    {liveSafety.wordCount} words ·{" "}
                    {lead.platform === "x"
                      ? `${liveSafety.charCount}/280 chars`
                      : `${liveSafety.charCount} chars`}
                  </span>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#111114] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-zinc-300">
                    Rule-Safe Anti-Ban Audit
                  </span>
                  <span
                    className={`font-mono text-[10.5px] ${
                      liveSafety.passed ? "text-emerald-400" : "text-amber-300"
                    }`}
                  >
                    {liveSafety.passed ? "4/4 passed" : `${4 - failedChecks.length}/4 passed`}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {liveSafety.checks.map((check) => (
                    <span
                      key={check.id}
                      title={check.detail}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        check.passed
                          ? "border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-300"
                          : "border-amber-500/35 bg-amber-500/[0.10] text-amber-300"
                      }`}
                    >
                      {check.passed ? (
                        <ShieldCheckIcon className="h-3 w-3 shrink-0" />
                      ) : (
                        <AlertCircleIcon className="h-3 w-3 shrink-0" />
                      )}
                      <span>{check.label}</span>
                    </span>
                  ))}
                </div>

                {failedChecks.length > 0 && (
                  <div className="space-y-1 pt-0.5">
                    {failedChecks.map((check) => (
                      <p
                        key={check.id}
                        className="text-[11.5px] leading-[1.45] text-amber-300/90"
                      >
                        {check.detail}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {mode === "live" &&
          hasCopiedLeadId === lead.id &&
          !quotaBlocked &&
          onSaveAndMarkReplied && (
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] bg-[#111114] px-4 py-2.5 sm:px-5">
              <span className="text-xs text-zinc-300">
                {isSavedPipeline
                  ? "Lead saved in your pipeline."
                  : "Track this conversation in your pipeline?"}
              </span>
              <button
                type="button"
                disabled={isSavingPipeline}
                onClick={() =>
                  isPro
                    ? onSaveAndMarkReplied(composerText)
                    : onOpenUpgrade()
                }
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/[0.10] px-3 py-1 text-[11.5px] font-medium text-emerald-200 transition-colors hover:border-emerald-400 hover:bg-emerald-500/[0.18] disabled:opacity-60"
              >
                <BookmarkIcon
                  filled={isSavedPipeline}
                  className="h-3 w-3"
                />
                <span>
                  {isSavingPipeline
                    ? "Saving..."
                    : isSavedPipeline
                      ? "Saved & Replied"
                      : "Save & Mark Replied"}
                </span>
              </button>
            </div>
          )}

        <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.07] bg-[#0B0B0E] px-4 py-3.5 sm:px-5">
          <button
            type="button"
            disabled={isLoading || quotaBlocked || isFreeQuotaExhausted}
            onClick={handleRegenerateClick}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            <span>Regenerate</span>
            {isFreeQuotaExhausted && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                Pro
              </span>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {mode === "live" && lead.url && (
              <a
                href={lead.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
              >
                <span>Open Thread</span>
                <ExternalLinkIcon className="h-3.5 w-3.5" />
              </a>
            )}

            <button
              type="button"
              disabled={isLoading || quotaBlocked || !composerText.trim()}
              onClick={handleCopy}
              className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color] duration-300 hover:-translate-y-[1px] hover:text-[#04120C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isCopied ? (
                <>
                  <CheckIcon className="h-3.5 w-3.5" />
                  <span>Copied — paste in thread</span>
                </>
              ) : (
                <>
                  <CopyIcon className="h-3.5 w-3.5" />
                  <span>Copy Reply</span>
                </>
              )}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
