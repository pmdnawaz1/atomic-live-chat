/**
 * One place for everything the pages say about the product and where it
 * lives. Set the env vars in `.env.production` (see README).
 */
export const site = {
  name: "Personal Smart AI",
  shortName: "Smart AI",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "hello@example.com",
  /** Google Play listing. Until it exists, the CTA becomes "join the beta" by email. */
  playUrl: process.env.NEXT_PUBLIC_PLAY_URL ?? "",
  tagline: "A private AI assistant that lives on your phone.",
  description:
    "Personal Smart AI is a ChatGPT-style assistant that runs on your Android phone. It works offline, looks things up on the web when you ask, and keeps your chats encrypted on your device. No account, no ads, no analytics.",
  /** Shown on the privacy policy. Bump whenever the policy text changes. */
  privacyUpdated: "2026-10-20",
} as const;

export function absoluteUrl(path = "/"): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}

export function downloadCta(): { href: string; label: string; external: boolean } {
  return site.playUrl
    ? { href: site.playUrl, label: "Get it on Google Play", external: true }
    : {
        href: `mailto:${site.contactEmail}?subject=${encodeURIComponent("Android beta")}`,
        label: "Join the Android beta",
        external: false,
      };
}
