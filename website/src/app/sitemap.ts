import type { MetadataRoute } from "next";
import { absoluteUrl, site } from "@/lib/site";

// Generated once at build time (static export).
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: absoluteUrl("/"), lastModified: now, changeFrequency: "weekly", priority: 1.0 },
    { url: absoluteUrl("/features"), lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: absoluteUrl("/compare"), lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: absoluteUrl("/download"), lastModified: now, changeFrequency: "daily", priority: 0.95 },
    { url: absoluteUrl("/faq"), lastModified: now, changeFrequency: "weekly", priority: 0.75 },
    {
      url: absoluteUrl("/privacy/"),
      lastModified: new Date(`${site.privacyUpdated}T00:00:00Z`),
      changeFrequency: "monthly",
      priority: 0.6,
    },
  ];
}
