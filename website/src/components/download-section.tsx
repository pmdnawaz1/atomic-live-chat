"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, QrCode as QrIcon, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadCta, site } from "@/lib/site";
import { QrCode } from "@/components/qr-code";

export function DownloadSection() {
  const [copied, setCopied] = useState(false);
  const playUrl = site.playUrl;

  if (!playUrl) {
    const cta = downloadCta();
    return (
      <section id="download" className="scroll-mt-20 border-t bg-muted/20 px-5 py-16 text-center">
        <h2 className="text-3xl font-bold tracking-tight">Android beta</h2>
        <p className="mx-auto my-5 max-w-md text-muted-foreground">
          Email us to request an invitation. Include your phone model so we can help you choose a model that fits.
        </p>
        <Button asChild className="rounded-full"><a href={cta.href}>{cta.label}</a></Button>
      </section>
    );
  }

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(playUrl);
      } else {
        // Fallback for older environments
        const textArea = document.createElement("textarea");
        textArea.value = playUrl;
        textArea.style.position = "fixed";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch (err) {
      console.error("Failed to copy link:", err);
    }
  };

  return (
    <section
      id="download"
      aria-label="Download Atomic Live Chat"
      className="scroll-mt-20 border-t bg-muted/20 py-24"
    >
      <div className="mx-auto max-w-6xl px-5">
        <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-gradient-to-b from-card to-card/60 p-8 shadow-sm transition-all duration-300 hover:shadow-lg sm:p-12 md:p-16">
          {/* Subtle background glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-primary/5 blur-3xl"
          />

          <div className="grid items-center gap-12 lg:grid-cols-[1.2fr_0.8fr]">
            {/* Left Column: Value proposition & action buttons */}
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide uppercase text-muted-foreground">
                <Smartphone className="size-4 text-foreground" aria-hidden />
                <span>Instant Android Installation</span>
                <span aria-hidden="true">·</span>
                <span>Google Play</span>
              </div>

              <h2 className="mt-4 text-3xl font-bold tracking-tight text-balance sm:text-5xl">
                Get Atomic Live Chat on your phone today.
              </h2>

              <p className="mt-4 max-w-xl text-base text-pretty text-muted-foreground sm:text-lg">
                Scan the QR code with your Android camera or open the store link directly. Download
                the AI once (~800 MB on Wi-Fi), and keep private, offline intelligence in your pocket
                wherever you go.
              </p>

              {/* Benefit markers without static pill badges */}
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
                  On-device chat
                </span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="size-4 text-primary" aria-hidden />
                  No account or subscription
                </span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="size-4 text-muted-foreground" aria-hidden />
                  Works in airplane mode
                </span>
              </div>

              {/* Primary Action Buttons */}
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button
                  asChild
                  size="lg"
                  className="h-12 rounded-full px-7 text-base font-medium shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <a href={playUrl} target="_blank" rel="noopener noreferrer">
                    <GooglePlayLogo className="mr-2 size-5" aria-hidden />
                    Get it on Google Play
                    <ExternalLink className="ml-2 size-4 opacity-70" aria-hidden />
                  </a>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={handleCopyLink}
                  className="h-12 rounded-full px-5 text-base font-medium transition-all duration-200 hover:-translate-y-0.5"
                  aria-live="polite"
                >
                  {copied ? (
                    <>
                      <Check className="mr-2 size-4 text-emerald-600 dark:text-emerald-400 animate-in zoom-in-75 duration-150" aria-hidden />
                      Link Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="mr-2 size-4 opacity-70" aria-hidden />
                      Copy Store Link
                    </>
                  )}
                </Button>
              </div>

              <p className="mt-3 text-xs text-muted-foreground">
                For Android phones. No telemetry or background tracking.
              </p>
            </div>

            {/* Right Column: High-contrast QR card container */}
            <div className="flex flex-col items-center justify-center">
              <div className="group relative rounded-3xl border border-border/80 bg-background p-6 shadow-md transition-all duration-300 hover:border-primary/40 hover:shadow-xl sm:p-8">
                {/* Visual scan frame brackets */}
                <div className="pointer-events-none absolute inset-4">
                  <div className="absolute top-0 left-0 size-4 border-t-2 border-l-2 border-foreground/40 transition-colors group-hover:border-foreground" />
                  <div className="absolute top-0 right-0 size-4 border-t-2 border-r-2 border-foreground/40 transition-colors group-hover:border-foreground" />
                  <div className="absolute bottom-0 left-0 size-4 border-b-2 border-l-2 border-foreground/40 transition-colors group-hover:border-foreground" />
                  <div className="absolute bottom-0 right-0 size-4 border-b-2 border-r-2 border-foreground/40 transition-colors group-hover:border-foreground" />
                </div>

                {/* QR code with white backing for crisp phone camera scanability */}
                <div className="relative flex size-[196px] items-center justify-center overflow-hidden rounded-2xl bg-white p-2 shadow-inner sm:size-[216px]">
                  <QrCode
                    value={playUrl}
                    size={190}
                    ariaLabel="Scan QR code to install Atomic Live Chat on Google Play"
                  />
                  {/* Subtle animated scan beam indicator on hover */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-primary/60 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-hover:animate-scan"
                  />
                </div>

                {/* Scan prompt instructions */}
                <div className="mt-4 flex flex-col items-center text-center">
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <QrIcon className="size-3.5 text-muted-foreground" aria-hidden />
                    Point phone camera to scan
                  </div>
                  <span className="mt-0.5 text-[11px] text-muted-foreground">
                    Opens directly to Google Play
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function GooglePlayLogo({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      role="img"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M3.609 1.814L13.792 12 3.61 22.186a2.373 2.373 0 0 1-.61-.914c-.16-.433-.243-.915-.243-1.439V4.167c0-.524.083-1.006.243-1.439.143-.388.356-.704.61-.914zM15.207 13.414l2.58 2.58-12.723 7.346 10.143-9.926zm0-2.828L5.064.66 17.787 8.006l-2.58 2.58zm1.414 1.414l3.568 2.06c1.077.622 1.077 1.636 0 2.258l-3.568 2.06-2.122-2.122 2.122-2.256z" />
    </svg>
  );
}
