import type { MetadataRoute } from "next";
import { absoluteUrl, site } from "@/lib/site";
import { changelog } from "@/lib/changelog";
import { posts } from "@/lib/posts";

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
    {
      url: absoluteUrl("/blog/"),
      lastModified: new Date(`${posts[posts.length - 1]?.isoDate ?? site.privacyUpdated}T00:00:00Z`),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...posts.map((post) => ({
      url: absoluteUrl(`/blog/${post.slug}/`),
      lastModified: new Date(`${post.isoDate}T00:00:00Z`),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    {
      url: absoluteUrl("/changelog/"),
      lastModified: new Date(`${changelog[0]?.isoDate ?? site.privacyUpdated}T00:00:00Z`),
      changeFrequency: "weekly",
      priority: 0.5,
    },
  ];
}
