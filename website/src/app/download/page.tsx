import type { Metadata } from "next";
import { Check, Download } from "lucide-react";
import { DownloadSection } from "@/components/download-section";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/download/" },
  title: "Android access and setup",
  description:
    "Get Atomic Live Chat for Android and set up your first offline model.",
};

export default function DownloadPage() {
  return (
    <div className="flex flex-col">
      {/* Header Banner */}
      <section className="mx-auto max-w-6xl px-5 pt-16 pb-12">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Download className="size-4 text-primary" />
            Android setup
          </div>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-balance sm:text-6xl">
            Get Atomic Live Chat on your phone.
          </h1>
          <p className="mt-6 text-lg text-pretty text-muted-foreground sm:text-xl">
            Once you have the app, download a model over Wi-Fi. You can then chat without a connection.
          </p>
        </div>
      </section>


      {/* Dedicated Interactive QR Section */}
      <DownloadSection />

      {/* Installation Guide & Requirements */}
      <section className="mx-auto max-w-6xl px-5 py-24">
        <div className="grid gap-12 md:grid-cols-2">
          {/* Hardware Requirements */}
          <div className="rounded-3xl border bg-card p-8 shadow-xs">
            <h2 className="text-2xl font-bold tracking-tight">System Requirements</h2>
            <ul className="mt-6 space-y-4 text-sm text-muted-foreground">
              <li className="flex items-start gap-3">
                <Check className="mt-0.5 size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <strong className="text-foreground">Operating System:</strong> Android 7.0 or later (API level 24+).
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="mt-0.5 size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <strong className="text-foreground">Memory (RAM):</strong> 3 GB recommended for the default model. 6 GB+
                  recommended for larger models (Phi-4-mini).
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="mt-0.5 size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <strong className="text-foreground">Storage:</strong> Approximately 1.2 GB of free
                  internal storage for base model weights and chat databases.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <Check className="mt-0.5 size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <strong className="text-foreground">Processor:</strong> ARM64 (aarch64) with
                  hardware FP16/NEON acceleration.
                </span>
              </li>
            </ul>
          </div>

          {/* 3 Steps Setup */}
          <div className="rounded-3xl border bg-card p-8 shadow-xs">
            <h2 className="text-2xl font-bold tracking-tight">3-Step Quick Start</h2>
            <ol className="mt-6 space-y-5 text-sm text-muted-foreground">
              <li className="flex items-start gap-4">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  1
                </span>
                <div>
                  <strong className="text-foreground">Install the app</strong>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {site.playUrl ? "Open Google Play using the button or QR code above." : "Follow the installation instructions in your beta invitation."}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-4">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  2
                </span>
                <div>
                  <strong className="text-foreground">One-time Model Fetch (Wi-Fi)</strong>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    On first launch, the app downloads LFM2.5 1.2B (~800 MB). This takes about 60
                    seconds on standard home broadband.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-4">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  3
                </span>
                <div>
                  <strong className="text-foreground">Chat Freely in Airplane Mode</strong>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Turn on airplane mode and try your first prompt. Web search needs a connection.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
