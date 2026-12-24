import { ImageResponse } from "next/og";
import { site } from "@/lib/site";

// Generated once at build time (static export).
export const dynamic = "force-static";

export const alt = `${site.name}: ${site.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "linear-gradient(135deg, #090d16 0%, #0f172a 50%, #1e293b 100%)",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        {/* Brand Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 32, fontWeight: 700 }}>
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 16,
                background: "#0284c7",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#ffffff",
              }}
            >
              <svg width="34" height="34" viewBox="0 0 32 32" fill="none">
                <path
                  d="M16 3L26 7.5V15C26 21.2 21.7 26.8 16 29C10.3 26.8 6 21.2 6 15V7.5L16 3Z"
                  stroke="#ffffff"
                  strokeWidth="2.5"
                />
                <circle cx="16" cy="15.5" r="3.2" fill="#ffffff" />
              </svg>
            </div>
            {site.name}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 20px",
              borderRadius: 30,
              background: "rgba(56, 189, 248, 0.12)",
              border: "1px solid rgba(56, 189, 248, 0.3)",
              fontSize: 18,
              color: "#38bdf8",
              fontWeight: 600,
            }}
          >
            On-device AI
          </div>
        </div>

        {/* Hero Title & Pitch */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div
            style={{
              fontSize: 66,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: -1.5,
              color: "#ffffff",
            }}
          >
            Private, Offline AI Chat for Android.
          </div>
          <div style={{ fontSize: 28, color: "#94a3b8", maxWidth: 960, lineHeight: 1.35 }}>
            Chat on your phone in airplane mode. Turn on search for current answers with sources.
          </div>
        </div>

        {/* Feature Badges Bottom Row */}
        <div style={{ display: "flex", alignItems: "center", gap: 28, fontSize: 20, color: "#cbd5e1" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#10b981" }}>●</span> 100% Airplane Mode Ready
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#38bdf8" }}>●</span> Live Web Search Grounding
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#f59e0b" }}>●</span> Local chat history
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#a855f7" }}>●</span> No Account Required
          </div>
        </div>
      </div>
    ),
    size,
  );
}
