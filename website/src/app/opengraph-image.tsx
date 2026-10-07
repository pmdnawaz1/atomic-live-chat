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
          padding: 80,
          background: "#171717",
          color: "#ececec",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 36, fontWeight: 700 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              background: "#ffffff",
              color: "#0d0d0d",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="34" height="34" viewBox="0 0 24 24" fill="#0d0d0d">
              <path d="M12 2.5c.6 3.9 1.9 6.4 3.7 7.8 1.4 1.1 3.2 1.6 5.8 1.7-2.6.1-4.4.6-5.8 1.7-1.8 1.4-3.1 3.9-3.7 7.8-.6-3.9-1.9-6.4-3.7-7.8C6.9 12.6 5.1 12.1 2.5 12c2.6-.1 4.4-.6 5.8-1.7C10.1 8.9 11.4 6.4 12 2.5z" />
            </svg>
          </div>
          {site.name}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>
            An AI you can talk to without anyone listening in.
          </div>
          <div style={{ fontSize: 32, color: "#b4b4b4" }}>
            Runs on your phone. Works offline. Searches the web when you ask.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
