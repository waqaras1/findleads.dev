"use client";

import { useEffect, useState } from "react";
import { GlobeIcon } from "@/components/icons/PlatformIcons";
import { extractDomainPreview } from "@/lib/radar/domain";

export { extractDomainPreview };

interface SiteFaviconProps {
  urlOrDomain: string;
  className?: string;
}

export function SiteFavicon({
  urlOrDomain,
  className = "h-4 w-4",
}: SiteFaviconProps) {
  const immediateHost = extractDomainPreview(urlOrDomain);
  const [debouncedHost, setDebouncedHost] = useState<string | null>(
    immediateHost
  );
  const [failedHost, setFailedHost] = useState<string | null>(null);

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

  if (!activeHost || failedHost === activeHost) {
    return <GlobeIcon className={`${className} shrink-0 text-zinc-400`} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(activeHost)}&sz=64`}
      alt=""
      width={16}
      height={16}
      aria-hidden="true"
      onError={() => setFailedHost(activeHost)}
      className={`${className} shrink-0 rounded-[4px] bg-white/[0.06] object-contain`}
    />
  );
}
