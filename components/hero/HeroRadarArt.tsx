interface TelemetryNode {
  id: string;
  cx: number;
  cy: number;
  coreColor: string;
  tracePath: string;
  hasPulse?: boolean;
  pulseDelay?: string;
}

const TELEMETRY_NODES: readonly TelemetryNode[] = [
  {
    id: "reddit",
    cx: 145,
    cy: 165,
    coreColor: "#FF4500",
    tracePath: "M 145 165 C 145 315, 290 365, 310 468",
    hasPulse: true,
    pulseDelay: "0s",
  },
  {
    id: "hacker-news",
    cx: 235,
    cy: 335,
    coreColor: "#FF6600",
    tracePath: "M 235 335 C 235 405, 330 420, 355 468",
  },
  {
    id: "x",
    cx: 1215,
    cy: 165,
    coreColor: "#FAFAFA",
    tracePath: "M 1215 165 C 1215 315, 1070 365, 1050 468",
  },
  {
    id: "linkedin",
    cx: 1125,
    cy: 335,
    coreColor: "#0A66C2",
    tracePath: "M 1125 335 C 1125 405, 1030 420, 1005 468",
    hasPulse: true,
    pulseDelay: "2.1s",
  },
];

const ORBITAL_RADII = [220, 315, 420, 535] as const;

const HORIZON_CX = 680;
const HORIZON_CY = 472;

export function HeroRadarArt() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      <div
        className="absolute left-1/2 top-[472px] h-[540px] w-[540px] -translate-x-1/2 -translate-y-1/2"
        style={{
          maskImage:
            "radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.45) 45%, transparent 72%)",
          WebkitMaskImage:
            "radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.45) 45%, transparent 72%)",
        }}
      >
        <div
          className="fl-radar-sweep h-full w-full rounded-full opacity-[0.14]"
          style={{
            background:
              "conic-gradient(from 0deg at 50% 50%, rgba(16, 185, 129, 0.9) 0deg, rgba(16, 185, 129, 0.25) 38deg, transparent 78deg, transparent 360deg)",
          }}
        />
      </div>

      <svg
        viewBox="0 0 1360 720"
        fill="none"
        className="absolute left-1/2 top-0 h-[720px] w-[1360px] -translate-x-1/2"
      >
        <defs>
          <radialGradient id="fl-center-calm" cx="50%" cy="38%" r="50%">
            <stop offset="0%" stopColor="#262626" />
            <stop offset="55%" stopColor="#525252" />
            <stop offset="100%" stopColor="#FFFFFF" />
          </radialGradient>

          <linearGradient id="fl-top-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#000000" />
            <stop offset="10%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#FFFFFF" />
          </linearGradient>

          <mask
            id="fl-orbital-mask"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1360"
            height="720"
          >
            <rect width="1360" height="720" fill="url(#fl-top-fade)" />
            <ellipse
              cx={HORIZON_CX}
              cy="195"
              rx="340"
              ry="155"
              fill="url(#fl-center-calm)"
            />
          </mask>

          <linearGradient id="fl-rail-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(255, 255, 255, 0)" />
            <stop offset="16%" stopColor="rgba(255, 255, 255, 0.045)" />
            <stop offset="78%" stopColor="rgba(255, 255, 255, 0.045)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
          </linearGradient>
        </defs>

        <g className="hidden md:block">
          <line
            x1="90"
            y1="0"
            x2="90"
            y2="720"
            stroke="url(#fl-rail-fade)"
            strokeWidth="1"
          />
          <line
            x1="1270"
            y1="0"
            x2="1270"
            y2="720"
            stroke="url(#fl-rail-fade)"
            strokeWidth="1"
          />
          <g stroke="rgba(255, 255, 255, 0.14)" strokeWidth="1">
            <line x1="85" y1={HORIZON_CY} x2="95" y2={HORIZON_CY} />
            <line x1="90" y1={HORIZON_CY - 5} x2="90" y2={HORIZON_CY + 5} />
            <line x1="1265" y1={HORIZON_CY} x2="1275" y2={HORIZON_CY} />
            <line x1="1270" y1={HORIZON_CY - 5} x2="1270" y2={HORIZON_CY + 5} />
          </g>
        </g>

        <g mask="url(#fl-orbital-mask)">
          {ORBITAL_RADII.map((radius) => (
            <circle
              key={radius}
              cx={HORIZON_CX}
              cy={HORIZON_CY}
              r={radius}
              stroke="rgba(255, 255, 255, 0.085)"
              strokeWidth="1"
            />
          ))}

          <circle
            cx={HORIZON_CX}
            cy={HORIZON_CY}
            r="368"
            stroke="rgba(255, 255, 255, 0.12)"
            strokeWidth="1"
            strokeDasharray="3 8"
          />

          <path
            d="M 388 354 A 315 315 0 0 1 513 205"
            stroke="rgba(16, 185, 129, 0.34)"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M 877 101 A 420 420 0 0 1 1064 301"
            stroke="rgba(16, 185, 129, 0.34)"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </g>

        <g className="hidden lg:block">
          {TELEMETRY_NODES.map((node) => (
            <g key={node.id}>
              <path
                d={node.tracePath}
                stroke="rgba(255, 255, 255, 0.09)"
                strokeWidth="1"
              />

              {node.hasPulse && (
                <path
                  d={node.tracePath}
                  pathLength={100}
                  stroke="#10B981"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  className="fl-signal-pulse"
                  style={{ animationDelay: node.pulseDelay }}
                />
              )}

              <circle
                cx={node.cx}
                cy={node.cy}
                r="13"
                stroke="rgba(255, 255, 255, 0.12)"
                strokeWidth="1"
              />
              <circle
                cx={node.cx}
                cy={node.cy}
                r="7"
                stroke="rgba(255, 255, 255, 0.22)"
                strokeWidth="1"
              />
              <g stroke="rgba(255, 255, 255, 0.16)" strokeWidth="1">
                <line
                  x1={node.cx}
                  y1={node.cy - 19}
                  x2={node.cx}
                  y2={node.cy - 15}
                />
                <line
                  x1={node.cx}
                  y1={node.cy + 15}
                  x2={node.cx}
                  y2={node.cy + 19}
                />
                <line
                  x1={node.cx - 19}
                  y1={node.cy}
                  x2={node.cx - 15}
                  y2={node.cy}
                />
                <line
                  x1={node.cx + 15}
                  y1={node.cy}
                  x2={node.cx + 19}
                  y2={node.cy}
                />
              </g>
              <circle cx={node.cx} cy={node.cy} r="2.5" fill={node.coreColor} />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
