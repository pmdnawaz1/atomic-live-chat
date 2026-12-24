import type { Metadata } from "next";
import Link from "next/link";
import { Check, Minus, X, ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/compare/" },
  title: "Compare cloud and local AI",
  description:
    "Honest comparison between cloud AI services (ChatGPT, Claude), raw local model runners (llama.cpp), and Atomic Live Chat.",
};

export default function ComparePage() {
  const rows = [
    {
      feature: "Works in airplane mode (No Internet)",
      cloud: "no",
      localRaw: "yes",
      smartAi: "yes",
      note: "Atomic Live Chat runs full inference in offline flight mode.",
    },
    {
      feature: "Knows current news & live web prices",
      cloud: "yes",
      localRaw: "no",
      smartAi: "yes",
      note: "Direct phone-to-search engine grounding with citations.",
    },
    {
      feature: "Data never leaves device without permission",
      cloud: "no",
      localRaw: "yes",
      smartAi: "yes",
      note: "Zero cloud telemetry, training pipelines, or log scraping.",
    },
    {
      feature: "No account or email registration required",
      cloud: "no",
      localRaw: "yes",
      smartAi: "yes",
      note: "Launch and immediately chat. No login gates.",
    },
    {
      feature: "Everyday user experience (like ChatGPT)",
      cloud: "yes",
      localRaw: "no",
      smartAi: "yes",
      note: "Polished markdown, code block copying, branching, and quick prompts.",
    },
    {
      feature: "Model selection catalog without terminal",
      cloud: "no",
      localRaw: "varies",
      smartAi: "yes",
      note: "Curated 1-tap download manager with storage quotas.",
    },
    {
      feature: "Branching conversation trees (edit past turns)",
      cloud: "yes",
      localRaw: "no",
      smartAi: "yes",
      note: "Forks alternate paths without deleting history.",
    },
    {
      feature: "Encrypted chat store",
      cloud: "no",
      localRaw: "no",
      smartAi: "yes",
      note: "The chat store uses an encryption key kept in secure storage.",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-5 py-16">
      <div className="max-w-3xl">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <ShieldCheck className="size-4 text-primary" />
          Technical & Privacy Comparison
        </div>
        <h1 className="mt-4 text-4xl font-bold tracking-tight text-balance sm:text-6xl">
          How does on-device chat compare?
        </h1>
        <p className="mt-6 text-lg text-pretty text-muted-foreground sm:text-xl">
          Compare where each tool runs your model, when it needs an internet connection, and how it handles your data. Features vary by provider and configuration.
        </p>
      </div>

      <div className="mt-12 overflow-x-auto rounded-3xl border bg-card shadow-sm">
        <table className="w-full min-w-[700px] text-left">
          <thead className="border-b bg-muted/60 text-sm text-muted-foreground">
            <tr>
              <th scope="col" className="px-6 py-4 font-semibold text-foreground">
                Feature / Criterion
              </th>
              <th scope="col" className="px-6 py-4 font-medium">
                Cloud Chatbots (ChatGPT / Claude)
              </th>
              <th scope="col" className="px-6 py-4 font-medium">
                Raw GGUF / Terminal Runners
              </th>
              <th scope="col" className="bg-primary/5 px-6 py-4 font-bold text-foreground">
                {site.name}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y text-sm">
            {rows.map((row) => (
              <tr key={row.feature} className="transition-colors hover:bg-muted/30">
                <th scope="row" className="px-6 py-4.5 font-medium text-foreground">
                  <div>{row.feature}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground font-normal">{row.note}</div>
                </th>
                <td className="px-6 py-4.5">
                  <ComparisonCell value={row.cloud} />
                </td>
                <td className="px-6 py-4.5">
                  <ComparisonCell value={row.localRaw} />
                </td>
                <td className="bg-primary/5 px-6 py-4.5 font-medium">
                  <ComparisonCell value={row.smartAi} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Summary Box */}
      <div className="mt-12 rounded-3xl border bg-muted/20 p-8 sm:p-10">
        <div className="grid items-center gap-8 md:grid-cols-[1.4fr_0.6fr]">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">
              Ready to take control of your private thoughts?
            </h2>
            <p className="mt-2 text-muted-foreground">
              Download the Android app, pick your preferred local model, and experience an assistant
              that never phones home.
            </p>
          </div>
          <div className="flex justify-start md:justify-end">
            <Button asChild size="lg" className="rounded-full px-7">
              <Link href="/download">
                Android setup <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ComparisonCell({ value }: { value: string }) {
  if (value === "yes") {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
        <Check className="size-4" aria-hidden="true" /> Yes
      </span>
    );
  }
  if (value === "no") {
    return (
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        <X className="size-4" aria-hidden="true" /> No
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground capitalize">
      <Minus className="size-4" aria-hidden="true" /> {value}
    </span>
  );
}
