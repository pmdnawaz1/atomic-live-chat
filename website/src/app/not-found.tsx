import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <section className="mx-auto max-w-xl px-5 py-32 text-center">
      <p className="text-sm font-semibold text-muted-foreground">404</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">This page doesn&apos;t exist.</h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Maybe it moved, maybe it never was. The home page definitely exists.
      </p>
      <Button asChild size="lg" className="mt-8 h-11 rounded-full px-6">
        <Link href="/">Go home</Link>
      </Button>
    </section>
  );
}
