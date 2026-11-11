import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { absoluteUrl, site } from "@/lib/site";
import { postBodies } from "@/lib/post-content";
import { posts } from "@/lib/posts";

export const dynamic = "force-static";

export function generateStaticParams() {
  return posts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = posts.find((p) => p.slug === slug);
  if (!post) return {};
  return {
    title: post.title,
    description: post.excerpt,
    alternates: { canonical: `/blog/${slug}/` },
    openGraph: {
      type: "article",
      url: `/blog/${slug}/`,
      title: `${post.title} · ${site.name}`,
      description: post.excerpt,
      publishedTime: `${post.isoDate}T00:00:00Z`,
      images: ["/opengraph-image"],
    },
  };
}

export default async function BlogPost({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = posts.find((p) => p.slug === slug);
  const Body = postBodies[slug];
  if (!post || !Body) notFound();
  const index = posts.findIndex((p) => p.slug === slug);
  const older = index > 0 ? posts[index - 1] : undefined;
  const newer = index < posts.length - 1 ? posts[index + 1] : undefined;
  return (
    <article className="mx-auto max-w-3xl px-5 py-16 sm:py-20">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.title,
          description: post.excerpt,
          datePublished: post.isoDate,
          author: { "@type": "Organization", name: site.name, url: site.url },
          mainEntityOfPage: absoluteUrl(`/blog/${slug}/`),
        }}
      />
      <p className="text-sm font-medium text-muted-foreground">
        <Link href="/blog/" className="hover:text-foreground">
          Blog
        </Link>{" "}
        / {post.date} · {post.minutes} min read
      </p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
        {post.title}
      </h1>
      <div className="mt-10">
        <Body />
      </div>
      <nav
        aria-label="More posts"
        className="mt-16 flex flex-col gap-3 border-t pt-8 sm:flex-row sm:justify-between"
      >
        {older ? (
          <Link href={`/blog/${older.slug}/`} className="group max-w-sm">
            <span className="text-sm text-muted-foreground">Older</span>
            <span className="block font-semibold group-hover:underline">{older.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {newer ? (
          <Link href={`/blog/${newer.slug}/`} className="group max-w-sm sm:text-right">
            <span className="text-sm text-muted-foreground">Newer</span>
            <span className="block font-semibold group-hover:underline">{newer.title}</span>
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </article>
  );
}
