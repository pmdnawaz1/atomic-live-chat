import release from "./release.json";

/**
 * One place for everything the pages say about the product and where it
 * lives. Set the env vars in `.env.production` (see README).
 */
export const site = {
  name: "Atomic Live Chat",
  shortName: "Atomic Live Chat",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "hello@example.com",
  playUrl: process.env.NEXT_PUBLIC_PLAY_URL?.trim() || "",
  tagline: "A private AI assistant that lives on your phone.",
  description:
    "Atomic Live Chat is a ChatGPT-style assistant that runs on your Android phone. It works offline, looks things up on the web when you ask, and keeps your chats encrypted on your device. No account, no ads, no analytics.",
  /** Shown on the privacy policy. Bump whenever the policy text changes. */
  privacyUpdated: "2026-12-24",
} as const;

export function absoluteUrl(path = "/"): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}

const repo = "https://github.com/pmdnawaz1/atomic-live-chat/releases";
const mirrored = process.env.NEXT_PUBLIC_MIRRORED_APK === "true";

export const apk = {
  ...release,
  mirrored,
  release: `${repo}/tag/v${release.version}`,
  url: mirrored
    ? absoluteUrl(`/downloads/${release.filename}`)
    : `${repo}/download/v${release.version}/${release.filename}`,
};

export function downloadCta() {
  return { href: apk.url, label: "Download APK", external: !mirrored };
}
