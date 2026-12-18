interface ProRadarNode {
  id: string;
  cx: number;
  cy: number;
  tracePath: string;
}

const FREE_UNLOCKED_NODES = [
  { id: "free-1", cx: 146, cy: 76 },
  { id: "free-2", cx: 186, cy: 112 },
  { id: "free-3", cx: 224, cy: 84 },
] as const;

const PRO_FOCAL_X = 212;
const PRO_FOCAL_Y = 44;

const PRO_RADAR_NODES: readonly ProRadarNode[] = [
  {
    id: "reddit",
    cx: 96,
    cy: 42,
    tracePath: `M 96 42 Q 154 28 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "x",
    cx: 120,
    cy: 86,
    tracePath: `M 120 86 Q 162 56 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "linkedin",
    cx: 148,
    cy: 126,
    tracePath: `M 148 126 Q 186 92 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "hn",
    cx: 192,
    cy: 148,
    tracePath: `M 192 148 Q 208 98 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "bluesky",
    cx: 74,
    cy: 78,
    tracePath: `M 74 78 Q 142 54 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "github",
    cx: 108,
    cy: 132,
    tracePath: `M 108 132 Q 164 98 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "indiehackers",
    cx: 158,
    cy: 74,
    tracePath: `M 158 74 Q 184 54 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
  {
    id: "stackoverflow",
    cx: 232,
    cy: 118,
    tracePath: `M 232 118 Q 228 82 ${PRO_FOCAL_X} ${PRO_FOCAL_Y}`,
  },
];

const CARD_ART_MASK =
  "radial-gradient(circle at 82% 20%, rgba(0, 0, 0, 0.96) 0%, rgba(0, 0, 0, 0.62) 48%, transparent 80%)";

export function FreeRadarArt() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-0 right-0 h-[220px] w-[260px] overflow-hidden select-none"
      style={{
        maskImage: CARD_ART_MASK,
        WebkitMaskImage: CARD_ART_MASK,
      }}
    >
      <svg viewBox="0 0 260 220" fill="none" className="h-full w-full">
        <g stroke="rgba(255, 255, 255, 0.09)" strokeWidth="1">
          <circle cx="212" cy="44" r="46" />
          <circle cx="212" cy="44" r="88" />
          <circle cx="212" cy="44" r="132" />
        </g>

        <circle
          cx="212"
          cy="44"
          r="174"
          stroke="rgba(255, 255, 255, 0.07)"
          strokeWidth="1"
          strokeDasharray="3 7"
        />

        <g stroke="rgba(255, 255, 255, 0.07)" strokeWidth="1">
          <line x1="78" y1="44" x2="255" y2="44" />
          <line x1="212" y1="0" x2="212" y2="188" />
        </g>

        {FREE_UNLOCKED_NODES.map((node) => (
          <g key={node.id}>
            <circle
              cx={node.cx}
              cy={node.cy}
              r="11"
              stroke="rgba(255, 255, 255, 0.16)"
              strokeWidth="1"
            />
            <circle
              cx={node.cx}
              cy={node.cy}
              r="6"
              stroke="rgba(16, 185, 129, 0.38)"
              strokeWidth="1"
            />
            <circle cx={node.cx} cy={node.cy} r="2.5" fill="#FAFAFA" />
          </g>
        ))}

        <circle cx="212" cy="44" r="3" fill="rgba(255, 255, 255, 0.55)" />
      </svg>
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
      className="pointer-events-none absolute top-0 right-0 h-[220px] w-[260px] overflow-hidden select-none"
      style={{
        maskImage: CARD_ART_MASK,
        WebkitMaskImage: CARD_ART_MASK,
      }}
    >
      <div
        className="fl-radar-sweep absolute top-[-66px] left-[102px] h-[220px] w-[220px] rounded-full opacity-[0.22]"
        style={{
          background:
            "conic-gradient(from 0deg at 50% 50%, rgba(16, 185, 129, 0.85) 0deg, rgba(16, 185, 129, 0.22) 42deg, transparent 84deg, transparent 360deg)",
        }}
      />

      <svg viewBox="0 0 260 220" fill="none" className="relative h-full w-full">
        <g stroke="rgba(255, 255, 255, 0.09)" strokeWidth="1">
          <circle cx={PRO_FOCAL_X} cy={PRO_FOCAL_Y} r="44" />
          <circle cx={PRO_FOCAL_X} cy={PRO_FOCAL_Y} r="84" />
          <circle cx={PRO_FOCAL_X} cy={PRO_FOCAL_Y} r="126" />
          <circle cx={PRO_FOCAL_X} cy={PRO_FOCAL_Y} r="168" />
        </g>

        <path
          d="M 102 96 A 126 126 0 0 1 162 -52"
          stroke="rgba(16, 185, 129, 0.34)"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M 134 78 A 84 84 0 0 0 226 126"
          stroke="rgba(16, 185, 129, 0.34)"
          strokeWidth="1.25"
          strokeLinecap="round"
        />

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
                    ? "rgba(16, 185, 129, 0.75)"
                    : "rgba(16, 185, 129, 0.22)"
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
          stroke="rgba(16, 185, 129, 0.4)"
          strokeWidth="1"
        />
        <circle cx={PRO_FOCAL_X} cy={PRO_FOCAL_Y} r="3.5" fill="#10B981" />
      </svg>
    </div>
  );
}
