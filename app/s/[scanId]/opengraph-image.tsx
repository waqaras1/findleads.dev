import { ImageResponse } from "next/og";
import { loadCompletedScan } from "@/lib/radar/store";
import { PLATFORM_SHORT_NAMES } from "@/lib/radar/types";

export const alt = "FindLeads.dev — Live Buyer Report";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function SharedReportOgImage({
  params,
}: {
  params: Promise<{ scanId: string }>;
}) {
  const { scanId } = await params;
  const record = await loadCompletedScan(scanId);

  const totalFound = record?.scoredLeads.length ?? 0;
  const productName = record
    ? record.profile.productName || record.profile.host
    : "FindLeads.dev";
  const host = record?.profile.host ?? "findleads.dev";
  const topScore =
    record && record.scoredLeads.length > 0
      ? record.scoredLeads[0].score.toFixed(1)
      : "9.4";

  const previewLeads = record ? record.scoredLeads.slice(0, 2) : [];

  const headlineText = record
    ? `${totalFound} live buyers found for ${productName}`
    : "Live buying-intent report across 8 communities";
  const sublineText = record
    ? `${host} · Top intent score ${topScore} · Updated ${new Date(record.scannedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
    : "Surface real buyer conversations and draft natural replies in seconds.";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          backgroundColor: "#09090B",
          color: "#FAFAFA",
          position: "relative",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "radial-gradient(ellipse 68% 45% at 50% 0%, rgba(16, 185, 129, 0.22), transparent 72%)",
          }}
        />

        <svg
          width="520"
          height="520"
          viewBox="0 0 520 520"
          fill="none"
          style={{
            position: "absolute",
            top: "-60px",
            right: "-40px",
            opacity: 0.7,
          }}
        >
          <circle
            cx="300"
            cy="220"
            r="90"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
          <circle
            cx="300"
            cy="220"
            r="165"
            stroke="rgba(16,185,129,0.22)"
            strokeWidth="1"
          />
          <circle
            cx="300"
            cy="220"
            r="240"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="1"
            strokeDasharray="4 8"
          />
          <circle cx="212" cy="148" r="4" fill="#10B981" />
          <circle cx="388" cy="176" r="4" fill="#34D399" />
          <circle cx="300" cy="220" r="5" fill="#10B981" />
        </svg>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none">
              <circle
                cx="12"
                cy="12"
                r="9.5"
                stroke="#FAFAFA"
                strokeOpacity="0.25"
                strokeWidth="1.5"
              />
              <circle
                cx="12"
                cy="12"
                r="5.5"
                stroke="#FAFAFA"
                strokeOpacity="0.5"
                strokeWidth="1.5"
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
              <circle cx="16.5" cy="7.5" r="1.8" fill="#10B981" />
              <circle cx="12" cy="12" r="2" fill="#FAFAFA" />
            </svg>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <span
                style={{
                  fontSize: "26px",
                  fontWeight: 600,
                  letterSpacing: "-0.02em",
                  color: "#FFFFFF",
                }}
              >
                FindLeads
              </span>
              <span
                style={{
                  fontSize: "26px",
                  fontWeight: 400,
                  color: "#71717A",
                }}
              >
                .dev
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              border: "1px solid rgba(255,255,255,0.12)",
              backgroundColor: "#111114",
              borderRadius: "9999px",
              padding: "8px 18px",
              fontSize: "15px",
              letterSpacing: "0.08em",
              color: "#D4D4D8",
            }}
          >
            <div
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "9999px",
                backgroundColor: "#10B981",
              }}
            />
            <span>SHARED BUYER REPORT</span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            maxWidth: "900px",
            position: "relative",
          }}
        >
          <div
            style={{
              fontSize: "54px",
              fontWeight: 600,
              lineHeight: 1.1,
              letterSpacing: "-0.035em",
              color: "#FAFAFA",
            }}
          >
            {headlineText}
          </div>
          <div
            style={{
              fontSize: "24px",
              lineHeight: 1.45,
              color: "#A1A1AA",
            }}
          >
            {sublineText}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "20px",
            position: "relative",
          }}
        >
          {previewLeads.length > 0 ? (
            previewLeads.map((lead) => (
              <div
                key={lead.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flex: 1,
                  borderRadius: "16px",
                  border: "1px solid rgba(255,255,255,0.10)",
                  backgroundColor: "#111114",
                  padding: "20px 24px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <span style={{ fontSize: "15px", color: "#A1A1AA" }}>
                    {PLATFORM_SHORT_NAMES[lead.platform]}
                  </span>
                  <span
                    style={{
                      fontSize: "19px",
                      fontWeight: 500,
                      color: "#FAFAFA",
                    }}
                  >
                    {lead.community}
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "17px",
                    color: "#E4E4E7",
                  }}
                >
                  <div
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "9999px",
                      backgroundColor:
                        lead.score >= 8.5 ? "#10B981" : "#F59E0B",
                    }}
                  />
                  <span>
                    {lead.score.toFixed(1)} · {lead.intentType}
                  </span>
                </div>
              </div>
            ))
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flex: 1,
                borderRadius: "16px",
                border: "1px solid rgba(255,255,255,0.10)",
                backgroundColor: "#111114",
                padding: "20px 24px",
              }}
            >
              <span style={{ fontSize: "19px", color: "#FAFAFA" }}>
                8 founder and tech communities scanned live
              </span>
              <span style={{ fontSize: "17px", color: "#10B981" }}>
                FindLeads.dev
              </span>
            </div>
          )}
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
