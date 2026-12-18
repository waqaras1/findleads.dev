"use client";

import { useState } from "react";
import { CheckIcon, ShareIcon } from "@/components/icons/PlatformIcons";
import { trackEvent } from "@/lib/analytics/posthog";

interface ShareReportButtonProps {
  scanId: string;
  host: string;
  label?: string;
  displayClass?: string;
  className?: string;
}

export function ShareReportButton({
  scanId,
  host,
  label = "Share Report",
  displayClass = "inline-flex",
  className = "",
}: ShareReportButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/s/${encodeURIComponent(scanId)}`;

    setCopied(true);
    trackEvent("report_shared", { scanId, host });
    window.setTimeout(() => {
      setCopied(false);
    }, 2500);

    try {
      await Promise.race([
        navigator.clipboard.writeText(shareUrl),
        new Promise((_, reject) =>
          window.setTimeout(() => reject(new Error("Clipboard timeout")), 250)
        ),
      ]);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = shareUrl;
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
  };

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      className={`${displayClass} shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${className}`.trim()}
    >
      {copied ? (
        <>
          <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
          <span>Link copied</span>
        </>
      ) : (
        <>
          <ShareIcon className="h-3.5 w-3.5 text-zinc-400" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
