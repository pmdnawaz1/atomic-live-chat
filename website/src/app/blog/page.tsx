import type { Metadata } from "next";
import Link from "next/link";
import { absoluteUrl, site } from "@/lib/site";
import { posts } from "@/lib/posts";

export const metadata: Metadata = {
  title: "Blog",
  description:
    "Plain answers about private AI: what chat apps keep, how offline assistants work, and how to judge privacy claims — including ours.",
  alternates: { canonical: "/blog/" },
  openGraph: {
    url: "/blog/",
    title: `Blog · ${site.name}`,
    images: ["/opengraph-image"],
  },
};

export default function BlogIndex() {
  return (
    <article className="mx-auto max-w-3xl px-5 py-16 sm:py-20">
      <p className="text-sm font-medium text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          {site.name}
        </Link>{" "}
        / Blog
      </p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
        One solid post a week.
      </h1>
      <p className="mt-4 text-lg text-muted-foreground">
        No growth hacks, no popups. Each post answers one real question about private AI.
      </p>
      <ul className="mt-12 space-y-2">
        {[...posts].reverse().map((post) => (
          <li key={post.slug}>
            <Link
              href={`/blog/${post.slug}/`}
              className="group block rounded-2xl border px-6 py-5 transition-colors hover:border-foreground/30"
            >
              <p className="text-sm text-muted-foreground">
                {post.date} · {post.minutes} min read
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight group-hover:underline">
                {post.title}
              </h2>
              <p className="mt-1 text-muted-foreground">{post.excerpt}</p>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-12 text-sm text-muted-foreground">
        Canonical:{" "}
        <a className="underline" href={absoluteUrl("/blog/")}>
          {absoluteUrl("/blog/")}
        </a>
      </p>
    </article>
  );
}
