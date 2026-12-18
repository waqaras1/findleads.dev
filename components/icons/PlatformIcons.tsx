import type { SVGProps } from "react";
import type { Platform } from "@/lib/radar/types";

type IconProps = SVGProps<SVGSVGElement>;

interface XIconProps extends IconProps {
  tone?: "dark" | "light";
}

interface HackerNewsIconProps extends IconProps {
  variant?: "badge" | "monogram";
}

function getSvgAccessibilityProps(props: IconProps) {
  const hasLabel = Boolean(props["aria-label"] || props["aria-labelledby"]);
  return hasLabel ? {} : { "aria-hidden": true as const };
}

export function FindLeadsMark({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle
        cx="12"
        cy="12"
        r="9.5"
        stroke="#FAFAFA"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <circle
        cx="12"
        cy="12"
        r="5.5"
        stroke="#FAFAFA"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      <path
        d="M12 12L12 2.5A9.5 9.5 0 0 1 21.5 12Z"
        fill="#10B981"
        fillOpacity="0.18"
      />
      <path
        d="M12 2.5A9.5 9.5 0 0 1 20.5 7.8"
        stroke="#10B981"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <line
        x1="12"
        y1="12"
        x2="18.1"
        y2="5.9"
        stroke="#10B981"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="16.5" cy="7.5" r="1.75" fill="#10B981" />
      <circle cx="12" cy="12" r="2" fill="#FAFAFA" />
    </svg>
  );
}

export function RedditIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="12" cy="12" r="11" fill="#FF4500" />
      <path
        d="M12.2 8.3L13.35 4.95L16.15 5.55"
        stroke="#FFFFFF"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16.9" cy="5.65" r="1.2" fill="#FFFFFF" />
      <circle cx="6.75" cy="11.65" r="1.5" fill="#FFFFFF" />
      <circle cx="17.25" cy="11.65" r="1.5" fill="#FFFFFF" />
      <ellipse cx="12" cy="13.4" rx="5.65" ry="4.3" fill="#FFFFFF" />
      <circle cx="9.9" cy="12.85" r="0.95" fill="#FF4500" />
      <circle cx="14.1" cy="12.85" r="0.95" fill="#FF4500" />
      <path
        d="M9.65 15.15C10.45 15.95 13.55 15.95 14.35 15.15"
        stroke="#FF4500"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HackerNewsIcon({
  variant = "badge",
  className,
  ...props
}: HackerNewsIconProps) {
  if (variant === "monogram") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={className}
        {...getSvgAccessibilityProps(props)}
        {...props}
      >
        <path
          d="M4.8 3.6H8.2L12 10.6L15.8 3.6H19.2L13.5 13.4V20.4H10.5V13.4L4.8 3.6Z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="#FF6600" />
      <path
        d="M7.2 6.5H9.45L12 11.15L14.55 6.5H16.8L13 13V17.7H11V13L7.2 6.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function XIcon({ tone = "light", className, ...props }: XIconProps) {
  const fill = tone === "dark" ? "#09090B" : "#FAFAFA";
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        fill={fill}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M13.86 10.46L21.14 2H19.42L13.09 9.35L8.04 2H2.22L9.86 13.11L2.22 22H3.95L10.62 14.23L15.96 22H21.78L13.86 10.46ZM11.5 13.21L10.72 12.1L4.57 3.3H7.22L12.19 10.41L12.96 11.51L19.42 20.75H16.77L11.5 13.21Z"
      />
    </svg>
  );
}

export function LinkedInIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="#0A66C2" />
      <circle cx="7.05" cy="7.5" r="1.45" fill="#FFFFFF" />
      <rect x="5.8" y="10.1" width="2.5" height="7.7" rx="0.3" fill="#FFFFFF" />
      <path
        d="M10.45 10.1H12.85V11.25C13.3 10.55 14.2 9.9 15.5 9.9C17.75 9.9 18.65 11.35 18.65 13.65V17.8H16.15V14.1C16.15 12.95 15.9 12.1 14.75 12.1C13.6 12.1 12.95 12.9 12.95 14.05V17.8H10.45V10.1Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function GlobeIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="12" cy="12" r="9.25" />
      <path d="M2.75 12h18.5" />
      <path d="M12 2.75a13.5 13.5 0 0 1 0 18.5 13.5 13.5 0 0 1 0-18.5Z" />
    </svg>
  );
}

export function ArrowRightIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export function ArrowUpRightIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M7 17 17 7" />
      <path d="M8.5 7H17v8.5" />
    </svg>
  );
}

export function CheckIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export function LockIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function MessageSquareIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M20.25 14.25a2.25 2.25 0 0 1-2.25 2.25H8.25L3.75 20.25V6A2.25 2.25 0 0 1 6 3.75h12A2.25 2.25 0 0 1 20.25 6v8.25Z" />
    </svg>
  );
}

export function ExternalLinkIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M14.5 4.5h5v5" />
      <path d="M10 14 19.5 4.5" />
      <path d="M18.5 13.5v4.25A2.25 2.25 0 0 1 16.25 20H6.25A2.25 2.25 0 0 1 4 17.75V7.75A2.25 2.25 0 0 1 6.25 5.5h4.25" />
    </svg>
  );
}

export function CopyIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function RefreshIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M21 12a9 9 0 0 0-15.5-6.3L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 15.5 6.3L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

export function XCloseIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function ShieldCheckIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M12 2.75 4.75 5.75v5.5c0 4.65 3.1 8.85 7.25 10 4.15-1.15 7.25-5.35 7.25-10v-5.5L12 2.75Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export function AlertCircleIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="12" cy="12" r="9.25" />
      <path d="M12 8v4.5" />
      <path d="M12 16h.01" />
    </svg>
  );
}

export function BookmarkIcon({
  filled = false,
  className,
  ...props
}: IconProps & { filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M6.5 4.25h11A1.25 1.25 0 0 1 18.75 5.5v14.75L12 16.25l-6.75 4V5.5A1.25 1.25 0 0 1 6.5 4.25Z" />
    </svg>
  );
}

export function TrashIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M4.5 7h15" />
      <path d="M9.5 4.25h5" />
      <path d="M7.25 7v11.5a1.5 1.5 0 0 0 1.5 1.5h6.5a1.5 1.5 0 0 0 1.5-1.5V7" />
      <path d="M10.25 11v5" />
      <path d="M13.75 11v5" />
    </svg>
  );
}

export function BellIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M17.5 15.25H6.5l1.35-1.85a4.5 4.5 0 0 0 .9-2.7V9.5a3.25 3.25 0 1 1 6.5 0v1.2a4.5 4.5 0 0 0 .9 2.7l1.35 1.85Z" />
      <path d="M10 18.25a2 2 0 0 0 4 0" />
    </svg>
  );
}

export function SearchIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="11" cy="11" r="6.75" />
      <path d="m16 16 4.25 4.25" />
    </svg>
  );
}

export function MenuIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M4.5 7h15" />
      <path d="M4.5 12h15" />
      <path d="M4.5 17h15" />
    </svg>
  );
}

export function PlatformIcon({
  platform,
  className = "h-3.5 w-3.5",
}: {
  platform: Platform;
  className?: string;
}) {
  switch (platform) {
    case "reddit":
      return <RedditIcon className={className} />;
    case "hn":
      return <HackerNewsIcon className={className} />;
    case "x":
      return <XIcon tone="light" className={className} />;
    case "linkedin":
      return <LinkedInIcon className={className} />;
  }
}
