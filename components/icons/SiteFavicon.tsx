"use client";

import { useEffect, useRef, useState } from "react";
import { GlobeIcon } from "@/components/icons/PlatformIcons";
import { extractDomainPreview } from "@/lib/radar/domain";

export { extractDomainPreview };

interface SiteFaviconProps {
  urlOrDomain: string;
  className?: string;
  size?: number;
}

function getDomainInitial(host: string): string {
  const stripped = host
    .toLowerCase()
    .trim()
    .replace(/^(?:www|app|ecom|ai|api|docs|blog|mail|portal)\./, "");
  const label = stripped.split(".")[0] ?? stripped;
  const match = label.match(/[a-z0-9]/i);
  return match ? match[0].toUpperCase() : "?";
}

export function SiteFavicon({
  urlOrDomain,
  className = "h-4 w-4",
  size = 16,
}: SiteFaviconProps) {
  const immediateHost = extractDomainPreview(urlOrDomain);
  const [debouncedHost, setDebouncedHost] = useState<string | null>(
    immediateHost
  );
  const [failedHost, setFailedHost] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!immediateHost) {
      return;
    }

    const timer = setTimeout(() => {
      setDebouncedHost(immediateHost);
    }, 220);

    return () => clearTimeout(timer);
  }, [immediateHost]);

  const activeHost = immediateHost ? debouncedHost : null;

  useEffect(() => {
    if (!activeHost) return;
    const img = imgRef.current;
    if (
      img &&
      img.complete &&
      img.naturalWidth > 0 &&
      img.naturalWidth <= 16 &&
      img.naturalHeight <= 16
    ) {
      // Catch already-cached 16x16 default Google globes synchronously after hydration
      const id = window.requestAnimationFrame(() => {
        setFailedHost(activeHost);
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [activeHost]);

  if (!activeHost) {
    return <GlobeIcon className={`${className} shrink-0 text-zinc-400`} />;
  }

  if (failedHost === activeHost) {
    const initial = getDomainInitial(activeHost);
    const fontSize = Math.max(9, Math.round(size * 0.62));
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size, fontSize }}
        className="inline-flex shrink-0 select-none items-center justify-center rounded-[4px] border border-white/[0.14] bg-[#181820] font-semibold leading-none text-zinc-200"
      >
        {initial}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={imgRef}
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(activeHost)}&sz=64`}
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      onLoad={(e) => {
        const { naturalWidth, naturalHeight } = e.currentTarget;
        if (naturalWidth <= 16 && naturalHeight <= 16) {
          setFailedHost(activeHost);
        }
      }}
      onError={() => setFailedHost(activeHost)}
      className={`${className} shrink-0 rounded-[4px] object-contain`}
    />
  );
}
