import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { site } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="border-t bg-muted/20">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-12 text-sm text-muted-foreground md:flex-row md:items-center">
        <div className="flex items-center gap-2.5">
          <LogoMark size={26} />
          <span className="font-medium text-foreground">
            {site.name}
          </span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="hidden text-xs sm:inline">
            Zero cookies, zero analytics, zero cloud trackers.
          </span>
        </div>
        <nav aria-label="Footer Navigation" className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium md:ml-auto">
          <Link href="/features" className="transition-colors hover:text-foreground">
            Features
          </Link>
          <Link href="/compare" className="transition-colors hover:text-foreground">
            Compare
          </Link>
          <Link href="/download" className="transition-colors hover:text-foreground">
            Download
          </Link>
          <Link href="/faq" className="transition-colors hover:text-foreground">
            FAQ
          </Link>
          <Link href="/privacy/" className="transition-colors hover:text-foreground">
            Privacy Policy
          </Link>
          <a href={`mailto:${site.contactEmail}`} className="transition-colors hover:text-foreground">
            Contact
          </a>
        </nav>
      </div>
    </footer>
  );
}
