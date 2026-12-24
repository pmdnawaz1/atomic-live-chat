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

const nextConfig: NextConfig = {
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
