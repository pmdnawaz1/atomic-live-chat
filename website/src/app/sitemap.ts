import type { MetadataRoute } from "next";
import { absoluteUrl, site } from "@/lib/site";

// Generated once at build time (static export).
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl("/"), lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    {
      url: absoluteUrl("/privacy/"),
      lastModified: new Date(`${site.privacyUpdated}T00:00:00Z`),
      changeFrequency: "monthly",
      priority: 0.6,
    },
  ];
}
