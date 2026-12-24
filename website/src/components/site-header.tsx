"use client";

import Link from "next/link";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { LogoMark } from "@/components/logo";
import { downloadCta, site } from "@/lib/site";

const links = [
  { href: "/features", label: "Features" },
  { href: "/compare", label: "Compare" },
  { href: "/download", label: "Download" },
  { href: "/faq", label: "FAQ" },
];

export function SiteHeader() {
  const cta = downloadCta();
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 lg:gap-6 lg:px-5">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <LogoMark />
          {site.name}
        </Link>
        <nav aria-label="Main" className="ml-auto hidden items-center gap-6 text-sm md:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
            </Link>
          ))}
        </nav>
        <Button asChild className="ml-auto hidden h-9 rounded-full px-4 sm:inline-flex md:ml-0">
          <a href={cta.href} {...(cta.external ? { target: "_blank", rel: "noopener" } : {})}>
            {cta.label}
          </a>
        </Button>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="ml-auto sm:ml-0 md:hidden" aria-label="Open menu">
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-72">
            <SheetHeader>
              <SheetTitle>{site.name}</SheetTitle>
            </SheetHeader>
            <nav aria-label="Mobile" className="flex flex-col gap-1 px-4">
              {[...links, { href: "/privacy/", label: "Privacy policy" }].map((l) => (
                <SheetClose asChild key={l.href}>
                  <Link href={l.href} className="rounded-lg px-3 py-2.5 text-base hover:bg-muted">
                    {l.label}
                  </Link>
                </SheetClose>
              ))}
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
