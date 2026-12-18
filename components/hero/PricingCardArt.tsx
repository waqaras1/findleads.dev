interface ProRadarNode {
  id: string;
  cx: number;
  cy: number;
  tracePath: string;
}

const FREE_FOCAL_X = 276;
const FREE_FOCAL_Y = 72;

const FREE_UNLOCKED_NODES = [
  { id: "free-1", cx: 176, cy: 62 },
  { id: "free-2", cx: 218, cy: 96 },
  { id: "free-3", cx: 332, cy: 58 },
] as const;

const PRO_FOCAL_X = 272;
const PRO_FOCAL_Y = 72;

const PRO_RADAR_NODES: readonly ProRadarNode[] = [
  {
    id: "reddit",
    cx: 138,
    cy: 48,
    tracePath: `M 138 48 Q 204 42 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "x",
    cx: 184,
    cy: 36,
    tracePath: `M 184 36 Q 232 46 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "linkedin",
    cx: 214,
    cy: 98,
    tracePath: `M 214 98 Q 246 92 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "hn",
    cx: 158,
    cy: 102,
    tracePath: `M 158 102 Q 214 96 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "bluesky",
    cx: 332,
    cy: 42,
    tracePath: `M 332 42 Q 302 52 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "github",
    cx: 374,
    cy: 68,
    tracePath: `M 374 68 Q 324 72 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "indiehackers",
    cx: 344,
    cy: 106,
    tracePath: `M 344 106 Q 306 94 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "stackoverflow",
    cx: 298,
    cy: 34,
    tracePath: `M 298 34 Q 288 52 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
];

const BAY_RADIAL_MASK =
  "radial-gradient(ellipse 78% 92% at 52% 42%, black 32%, transparent 96%)";

export function FreeRadarArt() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative h-[144px] w-full shrink-0 overflow-hidden select-none"
    >
      <div
        className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        style={{
          maskImage: BAY_RADIAL_MASK,
          WebkitMaskImage: BAY_RADIAL_MASK,
        }}
      >
        <svg
          viewBox="0 0 480 144"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          className="h-full w-full"
        >
          <g stroke="rgba(255, 255, 255, 0.09)" strokeWidth="1">
            <circle cx={FREE_FOCAL_X} cy={FREE_FOCAL_Y} r="24" />
            <circle cx={FREE_FOCAL_X} cy={FREE_FOCAL_Y} r="48" />
          </g>

          <g
            stroke="rgba(255, 255, 255, 0.075)"
            strokeWidth="1"
            strokeDasharray="3 6"
          >
            <path d="M 206 36 A 78 78 0 0 1 346 36" />
            <path d="M 202 106 A 78 78 0 0 0 350 106" />
            <path d="M 164 46 A 118 118 0 0 0 164 98" />
            <path d="M 388 46 A 118 118 0 0 1 388 98" />
          </g>

          <g stroke="rgba(255, 255, 255, 0.07)" strokeWidth="1">
            <line x1="120" y1={FREE_FOCAL_Y} x2="420" y2={FREE_FOCAL_Y} />
            <line x1={FREE_FOCAL_X} y1="14" x2={FREE_FOCAL_X} y2="130" />
          </g>

          {FREE_UNLOCKED_NODES.map((node) => (
            <g key={node.id}>
              <circle
                cx={node.cx}
                cy={node.cy}
                r="11"
                stroke="rgba(255, 255, 255, 0.14)"
                strokeWidth="1"
              />
              <circle
                cx={node.cx}
                cy={node.cy}
                r="6"
                stroke="rgba(16, 185, 129, 0.36)"
                strokeWidth="1"
              />
              <circle cx={node.cx} cy={node.cy} r="2.4" fill="#FAFAFA" />
            </g>
          ))}

          <circle
            cx={FREE_FOCAL_X}
            cy={FREE_FOCAL_Y}
            r="3"
            fill="rgba(255, 255, 255, 0.55)"
          />
        </svg>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0E0E11] via-[#0E0E11]/55 to-transparent" />
    </div>
  );
}

export function ProRadarArt({
  activePlatformIndex = null,
}: {
  activePlatformIndex?: number | null;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative h-[144px] w-full shrink-0 overflow-hidden select-none"
    >
      <div
        className="h-full w-full"
        style={{
          maskImage: BAY_RADIAL_MASK,
          WebkitMaskImage: BAY_RADIAL_MASK,
        }}
      >
        <svg
          viewBox="0 0 480 144"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          className="h-full w-full"
        >
          <defs>
            <linearGradient
              id="pro-radar-sweep-grad"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="80%"
            >
              <stop offset="0%" stopColor="rgba(16, 185, 129, 0.24)" />
              <stop offset="100%" stopColor="rgba(16, 185, 129, 0)" />
            </linearGradient>
          </defs>

          <g transform={`translate(${PRO_FOCAL_X} ${PRO_FOCAL_Y})`}>
            <g
              className="fl-radar-sweep"
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            >
              <circle cx="0" cy="0" r="108" fill="none" />
              <path
                d="M 0 0 L 96 -28 A 100 100 0 0 1 78 62 Z"
                fill="url(#pro-radar-sweep-grad)"
              />
            </g>
          </g>

          <g stroke="rgba(255, 255, 255, 0.08)" strokeWidth="1">
            <circle cx={PRO_FOCAL_X} cy={PRO_FOCAL_Y} r="24" />
            <circle cx={PRO_FOCAL_X} cy={PRO_FOCAL_Y} r="48" />
          </g>

          <g stroke="rgba(255, 255, 255, 0.065)" strokeWidth="1">
            <path d="M 190 46 A 86 86 0 0 1 354 46" />
            <path d="M 190 98 A 86 86 0 0 0 354 98" />
            <path
              d="M 148 36 A 132 132 0 0 0 148 108"
              strokeDasharray="3 6"
            />
            <path
              d="M 396 36 A 132 132 0 0 1 396 108"
              strokeDasharray="3 6"
            />
          </g>

          <path
            d="M 226 54 A 48 48 0 0 1 304 38"
            stroke="rgba(16, 185, 129, 0.34)"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M 228 92 A 48 48 0 0 0 314 96"
            stroke="rgba(16, 185, 129, 0.34)"
            strokeWidth="1.25"
            strokeLinecap="round"
          />

          <g stroke="rgba(255, 255, 255, 0.06)" strokeWidth="1">
            <line x1="110" y1={PRO_FOCAL_Y} x2="430" y2={PRO_FOCAL_Y} />
            <line x1={PRO_FOCAL_X} y1="14" x2={PRO_FOCAL_X} y2="130" />
          </g>

          {PRO_RADAR_NODES.map((node, index) => {
            const isActive = activePlatformIndex === index;
            return (
              <g key={node.id}>
                <path
                  d={node.tracePath}
                  stroke={
                    isActive
                      ? "rgba(16, 185, 129, 0.72)"
                      : "rgba(255, 255, 255, 0.11)"
                  }
                  strokeWidth={isActive ? "1.35" : "0.9"}
                  className="transition-all duration-200"
                />
                <circle
                  cx={node.cx}
                  cy={node.cy}
                  r={isActive ? "10" : "6.5"}
                  stroke={
                    isActive
                      ? "rgba(16, 185, 129, 0.78)"
                      : "rgba(16, 185, 129, 0.24)"
                  }
                  strokeWidth="1"
                  className="transition-all duration-200"
                />
                <circle
                  cx={node.cx}
                  cy={node.cy}
                  r={isActive ? "3.2" : "2.2"}
                  fill={isActive ? "#34D399" : "#10B981"}
                  className="transition-all duration-200"
                />
              </g>
            );
          })}

          <circle
            cx={PRO_FOCAL_X}
            cy={PRO_FOCAL_Y}
            r="9"
            stroke="rgba(16, 185, 129, 0.42)"
            strokeWidth="1"
          />
          <circle cx={PRO_FOCAL_X} cy={PRO_FOCAL_Y} r="3.4" fill="#10B981" />
        </svg>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#111114] via-[#111114]/55 to-transparent" />
    </div>
  );
}
