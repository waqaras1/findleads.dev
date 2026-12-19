import { useId, type SVGProps } from "react";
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

export function BriefcaseIcon({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true" {...props}>
      <rect x="3" y="7.5" width="18" height="12" rx="2.2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.5 7.5V5.8A1.8 1.8 0 0 1 10.3 4h3.4a1.8 1.8 0 0 1 1.8 1.8v1.7" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 12.6h18" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
    </svg>
  );
}

export function BuildingIcon({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true" {...props}>
      <path d="M4.5 20V6.2c0-.8.6-1.4 1.4-1.4h7.2c.8 0 1.4.6 1.4 1.4V20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14.5 10.2h3.6c.8 0 1.4.6 1.4 1.4V20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M3.5 20h17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M8 8.2h1.6M8 11.5h1.6M8 14.8h1.6M11.2 8.2h1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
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

export function BlueskyIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        d="M12 10.75C10.55 7.9 7.25 4.2 4.35 3.35C2.55 2.82 2.25 4.25 2.25 5.45C2.25 6.65 2.9 10.65 3.4 11.75C4.25 13.6 6.45 14.3 8.45 13.95C5.2 14.5 2.65 15.8 4.95 19.35C7.1 22.65 10.25 19.95 11.55 16.55C11.8 15.9 11.95 15.5 12 15.5C12.05 15.5 12.2 15.9 12.45 16.55C13.75 19.95 16.9 22.65 19.05 19.35C21.35 15.8 18.8 14.5 15.55 13.95C17.55 14.3 19.75 13.6 20.6 11.75C21.1 10.65 21.75 6.65 21.75 5.45C21.75 4.25 21.45 2.82 19.65 3.35C16.75 4.2 13.45 7.9 12 10.75Z"
        fill="#0085FF"
      />
    </svg>
  );
}

export function GitHubIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        fill="#FAFAFA"
        d="M12 2.25C6.61 2.25 2.25 6.61 2.25 12C2.25 16.31 5.04 19.96 8.91 21.25C9.4 21.34 9.58 21.04 9.58 20.78C9.58 20.55 9.57 19.93 9.57 19.12C6.86 19.71 6.29 17.81 6.29 17.81C5.84 16.68 5.2 16.38 5.2 16.38C4.32 15.78 5.27 15.79 5.27 15.79C6.25 15.86 6.76 16.8 6.76 16.8C7.63 18.29 9.04 17.86 9.6 17.61C9.69 16.98 9.94 16.55 10.22 16.31C8.06 16.06 5.79 15.23 5.79 11.5C5.79 10.44 6.17 9.57 6.79 8.89C6.69 8.64 6.36 7.65 6.89 6.31C6.89 6.31 7.71 6.05 9.57 7.31C10.35 7.09 11.18 6.98 12.01 6.98C12.84 6.98 13.67 7.09 14.45 7.31C16.31 6.05 17.13 6.31 17.13 6.31C17.66 7.65 17.33 8.64 17.23 8.89C17.85 9.57 18.23 10.44 18.23 11.5C18.23 15.24 15.95 16.06 13.79 16.3C14.14 16.6 14.45 17.19 14.45 18.1C14.45 19.4 14.44 20.45 14.44 20.78C14.44 21.04 14.62 21.35 15.11 21.25C18.97 19.96 21.75 16.31 21.75 12C21.75 6.61 17.39 2.25 12 2.25Z"
      />
    </svg>
  );
}

export function IndieHackersIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <rect x="2" y="2" width="20" height="20" rx="4.5" fill="#27272A" />
      <rect x="6.5" y="6.8" width="2.5" height="10.4" rx="0.5" fill="#FAFAFA" />
      <rect x="11.2" y="6.8" width="2.2" height="10.4" rx="0.4" fill="#FAFAFA" />
      <rect x="15.3" y="6.8" width="2.2" height="10.4" rx="0.4" fill="#FAFAFA" />
      <rect x="12.5" y="10.9" width="3.8" height="2.2" fill="#FAFAFA" />
    </svg>
  );
}

export function StackOverflowIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        d="M17.25 18.75V14.25H19V20.5H4.5V14.25H6.25V18.75H17.25Z"
        fill="#A1A1AA"
      />
      <path
        d="M8.1 14.3L15.4 15.85L15.75 14.15L8.45 12.6L8.1 14.3ZM9.05 10.75L15.8 13.9L16.55 12.3L9.8 9.15L9.05 10.75ZM10.95 7.35L16.65 12.1L17.75 10.75L12.05 6L10.95 7.35ZM14.65 3.65L13.25 4.7L17.7 10.7L19.1 9.65L14.65 3.65ZM7.95 17H15.45V15.25H7.95V17Z"
        fill="#F48024"
      />
    </svg>
  );
}

export function SearchTrendIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M4.5 16.5 10 11l3.5 3.5L19.5 8" />
      <path d="M14.5 8h5v5" />
    </svg>
  );
}

export function SlackIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        d="M5.8 14.8a2 2 0 1 1-2-2h2v2Zm1 0a2 2 0 0 1 4 0v5a2 2 0 1 1-4 0v-5Z"
        fill="#E01E5A"
      />
      <path
        d="M9.2 5.8a2 2 0 1 1 2-2v2h-2Zm0 1a2 2 0 0 1 0 4h-5a2 2 0 1 1 0-4h5Z"
        fill="#36C5F0"
      />
      <path
        d="M18.2 9.2a2 2 0 1 1 2 2h-2v-2Zm-1 0a2 2 0 0 1-4 0v-5a2 2 0 1 1 4 0v5Z"
        fill="#2EB67D"
      />
      <path
        d="M14.8 18.2a2 2 0 1 1-2 2v-2h2Zm0-1a2 2 0 0 1 0-4h5a2 2 0 1 1 0 4h-5Z"
        fill="#ECB22E"
      />
    </svg>
  );
}

export function DiscordIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        d="M19.3 5.8A15.4 15.4 0 0 0 15.4 4.6l-.5 1a14 14 0 0 0-5.8 0l-.5-1A15.4 15.4 0 0 0 4.7 5.8C2.2 9.5 1.5 13.1 1.9 16.7a15.7 15.7 0 0 0 4.8 2.4l1-1.6a10 10 0 0 1-1.6-.8l.4-.3a11.2 11.2 0 0 0 9.6 0l.4.3a10 10 0 0 1-1.6.8l1 1.6a15.7 15.7 0 0 0 4.8-2.4c.5-4.2-.8-7.8-2.4-10.9ZM8.9 14.5c-.9 0-1.6-.8-1.6-1.8s.7-1.8 1.6-1.8c.9 0 1.6.8 1.6 1.8s-.7 1.8-1.6 1.8Zm6.2 0c-.9 0-1.6-.8-1.6-1.8s.7-1.8 1.6-1.8c.9 0 1.6.8 1.6 1.8s-.7 1.8-1.6 1.8Z"
        fill="#5865F2"
      />
    </svg>
  );
}

export function GoogleGIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.5c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.4Z"
        fill="#4285F4"
      />
      <path
        d="M12 22c2.7 0 5-.9 6.7-2.4l-3.2-2.5c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.9v2.6A10 10 0 0 0 12 22Z"
        fill="#34A853"
      />
      <path
        d="M6.2 13.8A6 6 0 0 1 5.9 12c0-.6.1-1.2.3-1.8V7.6H2.9A10 10 0 0 0 2 12c0 1.6.4 3.1.9 4.4l3.3-2.6Z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.9 9.9 0 0 0 12 2a10 10 0 0 0-9.1 5.6l3.3 2.6C7 7.7 9.3 5.9 12 5.9Z"
        fill="#EA4335"
      />
    </svg>
  );
}

export function ShareIcon({ className, ...props }: IconProps) {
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
      <path d="M12 3v11" />
      <path d="m7.5 7.5 4.5-4.5 4.5 4.5" />
      <path d="M5 14.5v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

export function RadarMonitorIcon({ className, ...props }: IconProps) {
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
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12 17.5 6.5" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function MailIcon({ className, ...props }: IconProps) {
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
      <rect x="3.25" y="5.25" width="17.5" height="13.5" rx="2.25" />
      <path d="m4.5 7 7.5 5.25L19.5 7" />
    </svg>
  );
}

export function PauseIcon({ className, ...props }: IconProps) {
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
      <rect x="6.5" y="5" width="3.5" height="14" rx="1" />
      <rect x="14" y="5" width="3.5" height="14" rx="1" />
    </svg>
  );
}

export function PlayIcon({ className, ...props }: IconProps) {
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
      <path d="M7.5 5.5 18.5 12l-11 6.5V5.5Z" />
    </svg>
  );
}

export function UserSearchIcon({ className, ...props }: IconProps) {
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
      <circle cx="10" cy="8" r="4" />
      <path d="M3.5 19.5c.8-3 3.4-4.5 6.5-4.5 1.3 0 2.5.3 3.5.9" />
      <circle cx="17" cy="16.5" r="3" />
      <path d="m19.5 19 2 2" />
    </svg>
  );
}

export function FacebookIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

export function InstagramIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

export function ChevronDownIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function YouTubeIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        d="M21.58 7.19a2.51 2.51 0 0 0-1.77-1.77C18.25 5 12 5 12 5s-6.25 0-7.81.42a2.51 2.51 0 0 0-1.77 1.77C2 8.75 2 12 2 12s0 3.25.42 4.81a2.51 2.51 0 0 0 1.77 1.77C5.75 19 12 19 12 19s6.25 0 7.81-.42a2.51 2.51 0 0 0 1.77-1.77C22 15.25 22 12 22 12s0-3.25-.42-4.81Z"
        fill="#FF0000"
      />
      <path d="m10 15 5.19-3L10 9v6Z" fill="#FFFFFF" />
    </svg>
  );
}

export function SpotifyIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="12" cy="12" r="10" fill="#1DB954" />
      <path
        d="M7.8 9.9c2.9-.86 6.13-.68 8.75.56M8.3 12.8c2.38-.68 4.98-.52 7.08.5M8.9 15.55c1.82-.48 3.79-.34 5.38.43"
        stroke="#09090B"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FiverrIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="12" cy="12" r="10" fill="#1DBF73" />
      <path
        d="M14.9 16.5v-5.3H11v5.3H8.7v-5.3H7.4V9.4h1.3V8.9c0-1.9 1.2-3 3.1-3h1.6v1.9h-1.2c-.8 0-1.2.4-1.2 1.2v.4h6.1v7.1h-2.2Z"
        fill="#FFFFFF"
      />
      <circle cx="16" cy="7.3" r="1.25" fill="#FFFFFF" />
    </svg>
  );
}

export function UpworkIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="12" cy="12" r="10" fill="#14A800" />
      <path
        d="M15.6 9.5c-1.2 0-2 .8-2.4 2.1-.5-.9-.9-2-1.2-3.1h-1.8v4.3c0 1-.6 1.7-1.5 1.7-.9 0-1.5-.7-1.5-1.7V8.5H5.4v4.3c0 2 1.4 3.4 3.3 3.4 1.8 0 3.2-1.3 3.3-3.2l.4.8c-.4 1.3-.9 2.9-1.4 4.2h1.9l.9-2.8c.5.4 1.1.7 1.8.7 1.8 0 3.2-1.4 3.2-3.2 0-1.8-1.4-3.2-3.2-3.2Zm0 4.7c-.8 0-1.4-.6-1.4-1.5 0-.8.6-1.5 1.4-1.5.8 0 1.4.6 1.4 1.5 0 .8-.6 1.5-1.4 1.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function TikTokIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        d="M14.5 4h2.1c.2 1.6 1.1 2.9 2.9 3.4v2.2a6.4 6.4 0 0 1-2.9-.9v5.6a5.3 5.3 0 1 1-4.6-5.2v2.3a3 3 0 1 0 2.5 2.9V4Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function BehanceIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path
        d="M3.5 7h4.7c1.8 0 2.9.9 2.9 2.3 0 1-.5 1.8-1.4 2.1 1.1.3 1.8 1.2 1.8 2.4 0 1.7-1.3 2.8-3.3 2.8H3.5V7Zm2.2 3.8h2c.8 0 1.3-.3 1.3-1 0-.6-.5-1-1.3-1h-2v2Zm0 4h2.2c.9 0 1.4-.4 1.4-1.1 0-.7-.5-1.1-1.4-1.1H5.7v2.2ZM14 8.3h4.8v1.4H14V8.3Zm2.5 2.3c2.4 0 3.9 1.6 3.9 4v.4h-5.8c.2 1 1 1.5 2 1.5.9 0 1.5-.3 1.9-.9l1.5.9c-.7 1.1-1.8 1.7-3.4 1.7-2.5 0-4.2-1.6-4.2-3.9 0-2.2 1.7-3.7 4.1-3.7Zm-1.8 3h3.6c-.2-.9-.9-1.4-1.8-1.4s-1.6.5-1.8 1.4Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function DribbbleIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M4.2 10.6c4.2 0 7.9-.9 11.4-3.3M8.5 3.7c2.9 3.6 5.2 8.2 6.8 15.8M19.8 13.4c-3.8-.7-7.7.6-10.8 5.2" />
    </svg>
  );
}

export function MediumIcon({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" {...props}>
      <ellipse cx="7" cy="12" rx="5" ry="5.2" />
      <ellipse cx="15.4" cy="12" rx="2.6" ry="4.6" />
      <ellipse cx="20.2" cy="12" rx="1.3" ry="4.1" />
    </svg>
  );
}

export function SubstackIcon({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" {...props}>
      <path d="M5 4h14v2.6H5V4Zm0 4.2h14V21l-7-3.3L5 21V8.2Z" />
    </svg>
  );
}

export function DevToIcon({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true" {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2.4" />
      <path d="M6.5 9.2v5.6M6.5 9.2h1.6a2.8 2.8 0 0 1 0 5.6H6.5M12 12.1h2.7a1.5 1.5 0 0 0 0-2.9H12v5.6h2.8a1.5 1.5 0 0 0 0-2.9H12" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function GoogleSearchIcon({ className, ...props }: IconProps) {
  return <GoogleGIcon className={className} {...props} />;
}

export function MailVerifyIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

export function PodcastIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <circle cx="12" cy="11" r="2.2" />
      <path d="M8.5 14.5a5 5 0 1 1 7 0" />
      <path d="M5.7 17.3a9 9 0 1 1 12.6 0" />
      <path d="M12 13.2v7.3" />
    </svg>
  );
}

export function CalendarBookIcon({ className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
      <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
    </svg>
  );
}

export function GeminiSparkIcon(props: IconProps) {
  const rawId = useId();
  const gradId = `gemini-spark-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="2"
          y1="2"
          x2="22"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="45%" stopColor="#9B72CB" />
          <stop offset="80%" stopColor="#D96570" />
          <stop offset="100%" stopColor="#F4B400" />
        </linearGradient>
      </defs>
      <path
        d="M12 1.5C12.55 7.45 16.55 11.45 22.5 12C16.55 12.55 12.55 16.55 12 22.5C11.45 16.55 7.45 12.55 1.5 12C7.45 11.45 11.45 7.45 12 1.5Z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
}

export function ClaudeBurstIcon(props: IconProps) {
  const rayLengths = [10.2, 9.0, 8.4, 10.2, 9.0, 8.4, 10.2, 9.0, 8.4, 10.2, 9.0, 8.4];
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <g stroke="#D97757" strokeWidth="1.8" strokeLinecap="round">
        {rayLengths.map((length, index) => (
          <line
            key={index}
            x1="12"
            y1="12"
            x2="12"
            y2={12 - length}
            transform={`rotate(${index * 30} 12 12)`}
          />
        ))}
      </g>
    </svg>
  );
}

export function OpenAIMarkIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="#10A37F"
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073ZM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494ZM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646ZM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872Zm16.597 3.855-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667Zm2.01-3.023-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66Zm-12.64 4.135-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681Zm1.097-2.365 2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5Z" />
    </svg>
  );
}

export function AutoRouteIcon(props: IconProps) {
  const rawId = useId();
  const gradId = `auto-route-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      {...getSvgAccessibilityProps(props)}
      {...props}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="3"
          y1="21"
          x2="21"
          y2="3"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#6EE7B7" />
        </linearGradient>
      </defs>
      <path
        d="M9.5 3.5c.35 3.45 2.55 5.65 6 6-3.45.35-5.65 2.55-6 6-.35-3.45-2.55-5.65-6-6 3.45-.35 5.65-2.55 6-6Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M17.5 13c.22 2.15 1.35 3.28 3.5 3.5-2.15.22-3.28 1.35-3.5 3.5-.22-2.15-1.35-3.28-3.5-3.5 2.15-.22 3.28-1.35 3.5-3.5Z"
        fill="#6EE7B7"
        fillOpacity="0.92"
      />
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
    case "bluesky":
      return <BlueskyIcon className={className} />;
    case "github":
      return <GitHubIcon className={className} />;
    case "indiehackers":
      return <IndieHackersIcon className={className} />;
    case "stackoverflow":
      return <StackOverflowIcon className={className} />;
  }
}
