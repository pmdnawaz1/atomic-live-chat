import type { NextConfig } from "next";

// Absolute URLs (canonical links, sitemap, Open Graph) come from these.
// A production build without them would publish wrong URLs, so fail loudly.
if (process.env.NODE_ENV === "production") {
  const missing = ["NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_CONTACT_EMAIL"].filter(
    (key) => !process.env[key],
  );
  if (missing.length > 0) {
    throw new Error(
      `Set ${missing.join(" and ")} before building (see website/README.md).`,
    );
  }
}

const nextConfig: NextConfig = {
  // Plain static files: host on Cloudflare Pages, GitHub Pages, anything.
  output: "export",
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
