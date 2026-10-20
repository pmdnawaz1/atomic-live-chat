import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/lib/site";
import { changelog } from "@/lib/changelog";

export const metadata: Metadata = {
  title: "Changelog",
  description: `What changed in ${site.name}, newest first. Short entries, no marketing.`,
  alternates: { canonical: "/changelog/" },
  openGraph: {
    url: "/changelog/",
    title: `Changelog · ${site.name}`,
    images: ["/opengraph-image"],
  },
};

export default function Changelog() {
  return (
    <article className="mx-auto max-w-3xl px-5 py-16 sm:py-20">
      <p className="text-sm font-medium text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          {site.name}
        </Link>{" "}
        / Changelog
      </p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
        What changed.
      </h1>
      <div className="mt-12 space-y-12">
        {changelog.map((entry) => (
          <section key={entry.version}>
            <div className="flex flex-wrap items-baseline gap-x-4">
              <h2 className="text-2xl font-bold tracking-tight">{entry.version}</h2>
              <p className="text-sm text-muted-foreground">{entry.date}</p>
            </div>
            <ul className="mt-4 list-disc space-y-2 pl-6 text-lg leading-relaxed text-foreground/90 marker:text-muted-foreground">
              {entry.changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </article>
  );
}
