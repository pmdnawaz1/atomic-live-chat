"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apk, site } from "@/lib/site";
import { QrCode } from "@/components/qr-code";

export function DownloadSection() {
  const [copy, setCopy] = useState<"idle" | "done" | "manual">("idle");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(apk.url);
      setCopy("done");
      setTimeout(() => setCopy("idle"), 2200);
    } catch {
      setCopy("manual");
    }
  }

  return (
    <section id="download" aria-label="Android download" className="scroll-mt-20 border-y bg-muted/30">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-[1fr_auto] md:gap-16">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">
            Version {apk.version} · ARM64 · {apk.size} MB
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Download the Android APK
          </h2>
          <p className="mt-4 max-w-xl text-muted-foreground">
            For phones running 64-bit ARM Android 7.0 or later. The app downloads
            your chosen model separately. 32-bit Android is unsupported.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild size="lg" className="rounded-full">
              <a href={apk.url}><Download aria-hidden /> Download APK</a>
            </Button>
            <Button size="lg" variant="outline" className="rounded-full" onClick={copyLink} aria-live="polite">
              {copy === "done" ? <><Check aria-hidden />Link copied</> : <><Copy aria-hidden />Copy link</>}
            </Button>
          </div>
          {copy === "manual" && (
            <input aria-label="APK URL" readOnly value={apk.url} onFocus={(e) => e.target.select()}
              className="mt-3 w-full rounded border p-2 text-sm" />
          )}
          {!apk.mirrored && <p className="mt-3 text-sm">Sign in to GitHub with repository access to download.</p>}
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <a className="underline underline-offset-4" href={apk.release}>GitHub release notes</a>
            {site.playUrl && <a className="underline underline-offset-4" href={site.playUrl}>Get it on Google Play</a>}
          </div>
          <details className="mt-4 text-sm text-muted-foreground">
            <summary className="cursor-pointer">Verify the APK with SHA-256</summary>
            <code className="mt-2 block select-all break-all">{apk.sha256}</code>
          </details>
        </div>
        <figure className="hidden text-center md:block">
          <div className="rounded-2xl border bg-white p-3">
            <QrCode value={apk.url} size={196} ariaLabel="Scan QR code to download the ARM64 APK" />
          </div>
          <figcaption className="mt-3 text-sm text-muted-foreground">Scan with your Android phone</figcaption>
        </figure>
      </div>
    </section>
  );
}
