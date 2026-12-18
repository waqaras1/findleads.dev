interface DashboardRadarArtProps {
  variant?: "launchpad" | "ambient";
}

const LAUNCHPAD_RADII = [210, 310, 420, 535] as const;
const STAGE_CX = 600;
const STAGE_CY = 415;

export function DashboardRadarArt({
  variant = "ambient",
}: DashboardRadarArtProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      <div
        className="absolute inset-x-0 top-0 h-[260px]"
        style={{
          background:
            "radial-gradient(ellipse 62% 200px at 50% 0%, rgba(16, 185, 129, 0.10), transparent 72%)",
        }}
      />

      <div
        className="absolute inset-x-0 top-0 h-[440px] opacity-[0.09]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255, 255, 255, 0.35) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
          maskImage:
            "radial-gradient(ellipse 75% 65% at 50% 18%, #000 12%, transparent 78%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 75% 65% at 50% 18%, #000 12%, transparent 78%)",
        }}
      />

      {variant === "launchpad" && (
        <svg
          viewBox="0 0 1200 720"
          fill="none"
          className="absolute left-1/2 top-0 h-[720px] w-[1200px] -translate-x-1/2"
        >
          <defs>
            <radialGradient id="fl-dash-center-calm" cx="50%" cy="38%" r="52%">
              <stop offset="0%" stopColor="#1F1F1F" />
              <stop offset="55%" stopColor="#4D4D4D" />
              <stop offset="100%" stopColor="#FFFFFF" />
            </radialGradient>

            <linearGradient id="fl-dash-vert-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#000000" />
              <stop offset="12%" stopColor="#FFFFFF" />
              <stop offset="82%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#000000" />
            </linearGradient>

            <mask
              id="fl-dash-orbital-mask"
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="1200"
              height="720"
            >
              <rect width="1200" height="720" fill="url(#fl-dash-vert-fade)" />
              <ellipse
                cx={STAGE_CX}
                cy="255"
                rx="320"
                ry="145"
                fill="url(#fl-dash-center-calm)"
              />
            </mask>
          </defs>

          <g mask="url(#fl-dash-orbital-mask)">
            {LAUNCHPAD_RADII.map((radius) => (
              <circle
                key={radius}
                cx={STAGE_CX}
                cy={STAGE_CY}
                r={radius}
                stroke="rgba(255, 255, 255, 0.065)"
                strokeWidth="1"
              />
            ))}

            <circle
              cx={STAGE_CX}
              cy={STAGE_CY}
              r="365"
              stroke="rgba(255, 255, 255, 0.10)"
              strokeWidth="1"
              strokeDasharray="3 8"
            />

            <path
              d="M 314 298 A 310 310 0 0 1 445 147"
              stroke="rgba(16, 185, 129, 0.24)"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
            <path
              d="M 795 45 A 420 420 0 0 1 980 245"
              stroke="rgba(16, 185, 129, 0.24)"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          </g>

          <g
            className="hidden md:block"
            stroke="rgba(255, 255, 255, 0.14)"
            strokeWidth="1"
          >
            <line x1="125" y1={STAGE_CY} x2="135" y2={STAGE_CY} />
            <line x1="130" y1={STAGE_CY - 5} x2="130" y2={STAGE_CY + 5} />
            <line x1="1065" y1={STAGE_CY} x2="1075" y2={STAGE_CY} />
            <line x1="1070" y1={STAGE_CY - 5} x2="1070" y2={STAGE_CY + 5} />
          </g>
        </svg>
      )}
    </div>
  );
}
