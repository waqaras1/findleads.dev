"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BlueskyIcon,
  BriefcaseIcon,
  BuildingIcon,
  DevToIcon,
  FacebookIcon,
  GitHubIcon,
  GlobeIcon,
  HackerNewsIcon,
  InstagramIcon,
  LinkedInIcon,
  MediumIcon,
  RedditIcon,
  StackOverflowIcon,
  SubstackIcon,
  XIcon,
  YouTubeIcon,
} from "@/components/icons/PlatformIcons";
import { extractDomainPreview } from "@/lib/radar/domain";

export { extractDomainPreview };

type FaviconFallback = "globe" | "building" | "briefcase" | "none";

interface SiteFaviconProps {
  urlOrDomain: string;
  className?: string;
  size?: number;
  fallback?: FaviconFallback;
  onLoadStatus?: (loaded: boolean) => void;
  hideOnFallback?: boolean;
}

const failedFaviconHosts = new Set<string>();

function normalizeHost(raw: string): string {
  return raw.trim().toLowerCase().replace(/^www\./, "");
}

function renderPlatformMark(host: string, className: string): React.ReactNode | null {
  if (host.endsWith("linkedin.com") || host === "lnkd.in") {
    return <LinkedInIcon className={className} />;
  }
  if (host.endsWith("github.com") || host === "gitlab.com") {
    return <GitHubIcon className={className} />;
  }
  if (host === "x.com" || host.endsWith("twitter.com")) {
    return <XIcon tone="light" className={className} />;
  }
  if (host.endsWith("instagram.com")) {
    return <InstagramIcon className={className} />;
  }
  if (host.endsWith("facebook.com")) {
    return <FacebookIcon className={className} />;
  }
  if (host.endsWith("reddit.com")) {
    return <RedditIcon className={className} />;
  }
  if (host.endsWith("ycombinator.com")) {
    return <HackerNewsIcon className={className} />;
  }
  if (host.endsWith("youtube.com") || host === "youtu.be") {
    return <YouTubeIcon className={className} />;
  }
  if (host.endsWith("stackoverflow.com")) {
    return <StackOverflowIcon className={className} />;
  }
  if (host.endsWith("bsky.app")) {
    return <BlueskyIcon className={className} />;
  }
  if (host.endsWith("medium.com")) {
    return <MediumIcon className={className} />;
  }
  if (host.endsWith("substack.com")) {
    return <SubstackIcon className={className} />;
  }
  if (host === "dev.to" || host.endsWith(".dev.to")) {
    return <DevToIcon className={className} />;
  }
  return null;
}

function SemanticFallback({
  fallback,
  className,
  hideOnFallback,
}: {
  fallback: FaviconFallback;
  className: string;
  hideOnFallback?: boolean;
}) {
  if (hideOnFallback || fallback === "none") return null;
  if (fallback === "building") {
    return <BuildingIcon className={`${className} shrink-0 text-zinc-400`} />;
  }
  if (fallback === "briefcase") {
    return <BriefcaseIcon className={`${className} shrink-0 text-zinc-500`} />;
  }
  return <GlobeIcon className={`${className} shrink-0 text-zinc-400`} />;
}

export function SiteFavicon({
  urlOrDomain,
  className = "h-4 w-4",
  size = 16,
  fallback = "globe",
  onLoadStatus,
  hideOnFallback,
}: SiteFaviconProps) {
  const immediateHost = extractDomainPreview(urlOrDomain);
  const host = immediateHost ? normalizeHost(immediateHost) : null;
  const [failedHost, setFailedHost] = useState<string | null>(
    host && failedFaviconHosts.has(host) ? host : null
  );
  const imgRef = useRef<HTMLImageElement | null>(null);

  const platformMark = useMemo(
    () => (host ? renderPlatformMark(host, className) : null),
    [host, className]
  );

  useEffect(() => {
    if (platformMark) {
      onLoadStatus?.(true);
      return;
    }
    const img = imgRef.current;
    if (
      host &&
      img &&
      img.complete &&
      img.naturalWidth > 0 &&
      img.naturalWidth <= 16 &&
      img.naturalHeight <= 16
    ) {
      const id = window.requestAnimationFrame(() => {
        failedFaviconHosts.add(host);
        setFailedHost(host);
        onLoadStatus?.(false);
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [host, platformMark, onLoadStatus]);

  const activeHost = host;

  if (!activeHost) {
    return (
      <SemanticFallback
        fallback={fallback}
        className={className}
        hideOnFallback={hideOnFallback}
      />
    );
  }

  if (platformMark) {
    return <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center">{platformMark}</span>;
  }

  if (failedHost === activeHost || failedFaviconHosts.has(activeHost)) {
    return (
      <SemanticFallback
        fallback={fallback}
        className={className}
        hideOnFallback={hideOnFallback}
      />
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
          failedFaviconHosts.add(activeHost);
          setFailedHost(activeHost);
          onLoadStatus?.(false);
        } else {
          onLoadStatus?.(true);
        }
      }}
      onError={() => {
        failedFaviconHosts.add(activeHost);
        setFailedHost(activeHost);
        onLoadStatus?.(false);
      }}
      className={`${className} shrink-0 rounded-[4px] object-contain`}
    />
  );
}
