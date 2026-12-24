import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import release from "./src/lib/release.json";
import type { NextConfig } from "next";

if (process.env.NODE_ENV === "production") {
  const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || "about:blank");
  if (origin.protocol !== "https:" || origin.href !== origin.origin + "/") {
    throw new Error("Set NEXT_PUBLIC_SITE_URL to the HTTPS origin of the website.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "")) {
    throw new Error("Set NEXT_PUBLIC_CONTACT_EMAIL to the public support address.");
  }
  const play = process.env.NEXT_PUBLIC_PLAY_URL?.trim();
  if (play && new URL(play).origin !== "https://play.google.com") {
    throw new Error("NEXT_PUBLIC_PLAY_URL must point to Google Play.");
  }
}

const apk = `public/downloads/${release.filename}`;
const mirrored = existsSync(apk);
if (mirrored && createHash("sha256").update(readFileSync(apk)).digest("hex") !== release.sha256) {
  throw new Error("Local APK does not match the signed release. Fetch it again before building.");
}

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_MIRRORED_APK: String(mirrored) },
  output: "standalone",
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
