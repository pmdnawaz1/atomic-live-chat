import type { Metadata } from "next";
import Link from "next/link";
import {
  ArchiveRestore,
  ArrowRight,
  BatteryCharging,
  BookmarkCheck,
  Check,
  Cpu,
  GitBranch,
  Globe,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/features/" },
  title: "Features · Offline Models, Privacy & Live Grounding",
  description:
    "Explore on-device models, web search with sources, conversation branches, memory, and local backups.",
};

export default function FeaturesPage() {
  const models = [
    {
      name: "LFM2.5 1.2B",
      size: "3 GB RAM recommended",
      role: "Default conversational model",
      specs: "Low memory footprint, ideal for daily tasks.",
    },
    {
      name: "Phi-4-mini",
      size: "6 GB RAM recommended",
      role: "Reasoning & Coding specialist",
      specs: "Strong math, code explanation, and structured reasoning capabilities.",
    },
    {
      name: "Gemma 4 e2b",
      size: "4 GB RAM recommended",
      role: "Creative & Analytical tasks",
      specs: "Nuanced writing, rich vocabulary, and comprehensive summaries.",
    },
  ];

  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-5 pt-16 pb-20">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Sparkles className="size-4 text-primary" />
            Complete Feature Directory
          </div>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-balance sm:text-6xl">
            Everything your AI should do. Without leaving your phone.
          </h1>
          <p className="mt-6 text-lg text-pretty text-muted-foreground sm:text-xl">
            From on-device quantized neural execution to direct-device web grounding, every feature
            in {site.name} was built with a single rule: your conversations belong solely to you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 rounded-full px-7 text-base">
              <Link href="/download">Get Atomic Live Chat</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 rounded-full px-6 text-base">
              <Link href="/compare">Compare with Cloud AI</Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="h-12 rounded-full px-5 text-base text-muted-foreground hover:text-foreground">
              <a href="#efficiency">
                <BatteryCharging className="mr-2 size-4 text-emerald-600 dark:text-emerald-400" />
                Battery & Power
              </a>
            </Button>
          </div>
        </div>
      </section>


      {/* Model Catalog Section */}
      <section className="mx-auto max-w-6xl px-5 py-24">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Curated on-device model catalog
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Switch models freely. Download once over Wi-Fi, then run them indefinitely in airplane mode.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-3">
          {models.map((model) => (
            <div
              key={model.name}
              className="rounded-2xl border bg-card p-6 shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <div className="grid size-10 place-items-center rounded-xl bg-muted text-primary">
                  <Cpu className="size-5" />
                </div>
                <span className="font-mono text-xs font-semibold text-muted-foreground">
                  {model.size}
                </span>
              </div>
              <h3 className="mt-4 text-xl font-bold">{model.name}</h3>
              <p className="mt-1 text-xs font-semibold text-primary">{model.role}</p>
              <p className="mt-3 text-sm text-muted-foreground">{model.specs}</p>
              <div className="mt-6 border-t pt-4">
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  Runs 100% on-device
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section id="efficiency" className="scroll-mt-20 border-y bg-muted/30 px-5 py-16">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-3xl font-bold tracking-tight">Battery and performance</h2>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
            Generating answers uses your phone’s processor. For longer sessions, try the
            smallest model first and start a new thread when you switch topics.
            Speed and battery use vary by device, model, and conversation length.
          </p>
        </div>
      </section>

      {/* Core Architectural Pillars */}
      <section className="border-t bg-muted/20 py-24 px-5">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Built like an everyday chat app, engineered like a vault
          </h2>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Globe,
                title: "Live Web Grounding",
                desc: "Ask about current events, sports, or stock prices. The phone queries DuckDuckGo directly over HTTPS, ingests raw text, and generates numbered citations.",
              },
              {
                icon: Lock,
                title: "AES-256 Storage",
                desc: "Chat history and settings use encrypted MMKV storage. Android secure storage protects the key.",
              },
              {
                icon: GitBranch,
                title: "Tree-Based Branching",
                desc: "Edit any past message or regenerate an answer without destroying conversation history. Switch back and forth between branches seamlessly.",
              },
              {
                icon: BookmarkCheck,
                title: "Controlled Memory Notes",
                desc: "Pin permanent facts (diet, location, tone preference). The AI references them when generating replies. You can inspect or delete them anytime.",
              },
              {
                icon: ArchiveRestore,
                title: "Local backups",
                desc: "Save a backup to a file you control. Backups are unencrypted, so keep them in a private location.",
              },
              {
                icon: ShieldCheck,
                title: "Optional sync",
                desc: "Use chat without signing in, or connect a sync server to access your conversations across devices.",
              },
            ].map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl border bg-background p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-md"
              >
                <div className="grid size-10 place-items-center rounded-xl bg-muted text-primary shadow-xs">
                  <Icon className="size-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-16 flex justify-center">
            <Button asChild size="lg" className="rounded-full px-8">
              <Link href="/download">
                Ready to switch? Install for Android <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
