import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { site } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-muted-foreground md:flex-row md:items-center">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-6" />
          <span>
            {site.name}. This site has no cookies, no analytics and no trackers.
          </span>
        </div>
        <nav aria-label="Footer" className="flex gap-6 md:ml-auto">
          <Link href="/blog/" className="hover:text-foreground">
            Blog
          </Link>
          <Link href="/changelog/" className="hover:text-foreground">
            Changelog
          </Link>
          <Link href="/privacy/" className="hover:text-foreground">
            Privacy policy
          </Link>
          <a href={`mailto:${site.contactEmail}`} className="hover:text-foreground">
            Contact
          </a>
        </nav>
      </div>
    </footer>
  );
}
