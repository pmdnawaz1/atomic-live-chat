import Link from "next/link";
import {
  ArchiveRestore,
  BookmarkCheck,
  Check,
  FileText,
  GitBranch,
  Globe,
  Lock,
  Minus,
  PlaneTakeoff,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { JsonLd } from "@/components/json-ld";
import { WaitlistForm } from "@/components/waitlist-form";
import { PhoneMock } from "@/components/phone-mock";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { faq } from "@/lib/faq";
import { absoluteUrl, downloadCta, site } from "@/lib/site";

export default function Home() {
  const cta = downloadCta();
  const ctaProps = cta.external ? { target: "_blank", rel: "noopener" } : {};

  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "MobileApplication",
            name: site.name,
            operatingSystem: "Android",
            applicationCategory: "UtilitiesApplication",
            description: site.description,
            url: site.url,
            image: absoluteUrl("/opengraph-image"),
            ...(site.playUrl ? { installUrl: site.playUrl } : {}),
            featureList: [
              "Runs on your phone, works offline",
              "Live web search with sources, straight from your phone",
              "Chats encrypted on the device",
              "No account, no ads, no analytics",
              "Backup and restore to a file",
            ],
          },
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faq.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: f.a },
            })),
          },
        ]}
      />

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pt-14 pb-20 md:grid-cols-[1.15fr_0.85fr] md:pt-20">
        <div>
          <Badge variant="secondary" className="rounded-full px-3 py-1 text-sm">
            <PlaneTakeoff aria-hidden /> Android · works in airplane mode
          </Badge>
          <h1 className="mt-5 text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-6xl">
            An AI you can talk to without anyone listening in.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-pretty text-muted-foreground sm:text-xl">
            {site.name} is a chat assistant that runs on your phone, not on someone else&apos;s
            server. Ask it anything on a flight, in a basement, or with one bar of signal. When you
            need today&apos;s news or prices, it looks them up and shows you where the answer came
            from.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 rounded-full px-6 text-base">
              <a href={cta.href} {...ctaProps}>
                {cta.label}
              </a>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 rounded-full px-6 text-base">
              <Link href="#privacy">How we handle your data</Link>
            </Button>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            No sign-up. Each model is a separate download — grab the first one on Wi-Fi.
          </p>
        </div>
        <PhoneMock />
      </section>

      {/* Proof points */}
      <section aria-label="At a glance" className="border-y bg-muted/40">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-5 py-8 text-center md:grid-cols-4">
          {[
            ["0", "analytics or ad trackers"],
            ["0", "accounts needed"],
            ["AES-256", "encryption on your phone"],
            ["100%", "of chatting works offline, once a model is downloaded"],
          ].map(([value, label]) => (
            <div key={label}>
              <dt className="sr-only">{label}</dt>
              <dd className="text-2xl font-bold tracking-tight">{value}</dd>
              <dd className="text-sm text-muted-foreground">{label}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Everything you&apos;d expect from a chat app. Minus the part where it reads your diary.
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            It looks and works like the AI apps you already use, so there&apos;s nothing new to
            learn. The difference is where the thinking happens.
          </p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: PlaneTakeoff,
              title: "Works offline",
              body: "The AI model lives on your phone. No signal, no problem. Your questions never wait on a data center.",
            },
            {
              icon: Globe,
              title: "Answers about today",
              body: "Tap Search and it checks the web from your phone, reads the pages, and answers with numbered sources you can open.",
            },
            {
              icon: Lock,
              title: "Locked on your device",
              body: "Chats are stored with AES-256 encryption, and the key sits in your phone's secure hardware keystore.",
            },
            {
              icon: Sparkles,
              title: "Answers that are easy to read",
              body: "Bold key points, lists, tables for comparisons, code with a copy button. Not a wall of text.",
            },
            {
              icon: GitBranch,
              title: "Edit and try again",
              body: "Change a question or regenerate an answer. Every version is kept, and you can flip between them.",
            },
            {
              icon: BookmarkCheck,
              title: "Memory you control",
              body: "Pin a few facts (“I'm vegetarian”, “I live in Pune”) and every answer takes them into account. Delete them any time.",
            },
            {
              icon: ArchiveRestore,
              title: "Backups you own",
              body: "Save all your chats to one file, in a folder you choose. Load it on a new phone in seconds. No cloud required.",
            },
            {
              icon: FileText,
              title: "Bring your own text",
              body: "Attach a text file or a saved web page and ask questions about it. Export any chat as PDF or Markdown.",
            },
            {
              icon: ShieldCheck,
              title: "Personas for real life",
              body: "Everyday help, writing coach, philosophy, a gentle listener, general health info, plus study, code and translation help. Each with its own tone and defaults.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-2xl bg-muted/60 p-6">
              <div className="mb-4 grid size-10 place-items-center rounded-xl bg-background">
                <Icon className="size-5" aria-hidden />
              </div>
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-1.5 text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy / data flow */}
      <section id="privacy" className="scroll-mt-20 border-t bg-muted/30">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
              We&apos;re not in the data business. Here&apos;s exactly where yours goes.
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              Most AI apps are free because your conversations are the product, or the training
              data. We built this one so there&apos;s nothing to sell. These are the only four
              situations where anything leaves your phone: model downloads, web search, pages you open in the built-in browser, and optional sync.
            </p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-2xl border-2 border-emerald-600/50 p-6 dark:border-emerald-400/40">
              <p className="text-xs font-bold tracking-wider text-emerald-700 uppercase dark:text-emerald-400">
                Always
              </p>
              <h3 className="mt-2 text-lg font-semibold">Stays on your phone</h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
                <li>Every message you type and every answer</li>
                <li>Your pinned memory and settings</li>
                <li>Search API keys, if you add any</li>
                <li>The AI itself, once downloaded</li>
              </ul>
            </div>
            <div className="rounded-2xl border p-6">
              <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                Only when you search
              </p>
              <h3 className="mt-2 text-lg font-semibold">Your question goes to a search engine</h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
                <li>Sent directly from your phone, never through us</li>
                <li>DuckDuckGo by default, Bing as a backup</li>
                <li>Only your question, plus a few topic words on follow-ups — never your full history</li>
                <li>On in every chat — tap the globe to turn it off, and it never searches in airplane mode</li>
              </ul>
            </div>
            <div className="rounded-2xl border p-6">
              <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                Only when you download a model
              </p>
              <h3 className="mt-2 text-lg font-semibold">The model file comes from Hugging Face</h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
                <li>Each model is a separate download, fetched once</li>
                <li>Sent straight from your phone, never through us</li>
                <li>Hugging Face sees your IP and which file you asked for</li>
              </ul>
            </div>
            <div className="rounded-2xl border p-6">
              <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                Only when you browse
              </p>
              <h3 className="mt-2 text-lg font-semibold">Pages you open load directly</h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
                <li>Opening a source loads the site, like any browser</li>
                <li>Sites may set their own cookies on your phone</li>
                <li>Nothing passes through our servers</li>
              </ul>
            </div>
            <div className="rounded-2xl border p-6">
              <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                Only if you turn it on
              </p>
              <h3 className="mt-2 text-lg font-semibold">Sync between your devices</h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
                <li>Needs an account, which is optional</li>
                <li>You can point it at a server you run yourself</li>
                <li>API keys are never synced</li>
                <li>Delete your account and everything on the server goes with it</li>
              </ul>
            </div>
          </div>
          <p className="mt-8 text-muted-foreground">
            The details, including the things we&apos;d rather you knew up front, are in the{" "}
            <Link href="/privacy/" className="font-medium text-foreground underline underline-offset-4">
              privacy policy
            </Link>
            . It&apos;s written in plain English.
          </p>
        </div>
      </section>

      {/* Comparison */}
      <section id="compare" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Somewhere between a cloud chatbot and a tinkerer&apos;s toy
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Cloud chatbots are polished but see everything. Offline model apps are private but
            usually stuck in the past and built for people who know what a GGUF file is. We wanted
            both halves.
          </p>
        </div>
        <div className="mt-10 overflow-x-auto rounded-2xl border">
          <table className="w-full min-w-[640px] text-left">
            <thead className="bg-muted/50 text-sm text-muted-foreground">
              <tr>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  &nbsp;
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Cloud chatbots
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Offline model apps
                </th>
                <th scope="col" className="bg-primary/5 px-5 py-3.5 font-semibold text-foreground">
                  {site.name}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(
                [
                  ["Works with no internet", "no", "yes", "yes"],
                  ["Knows today's news and prices", "yes", "no", "yes"],
                  ["Your chats stay on your device", "no", "yes", "yes"],
                  ["Use it without an account", "varies", "yes", "yes"],
                  ["Feels like a normal chat app", "yes", "varies", "yes"],
                  ["Pick the model yourself", "no", "yes", "yes"],
                ] as const
              ).map(([row, ...cells]) => (
                <tr key={row}>
                  <th scope="row" className="px-5 py-4 font-medium">
                    {row}
                  </th>
                  {cells.map((cell, i) => (
                    <td key={i} className={`px-5 py-4 ${i === 2 ? "bg-primary/5 font-medium" : ""}`}>
                      <Cell value={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          General categories as of October 2026, not individual products. Plenty of apps sit
          somewhere in between. You can also import your own GGUF model files in the app.
        </p>
      </section>

      {/* Honest limits */}
      <section className="border-t bg-muted/30">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-24 md:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
              What it&apos;s not good at (yet)
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              We&apos;d rather you hear this from us than find out the annoying way.
            </p>
          </div>
          <ul className="space-y-5 text-muted-foreground">
            <li>
              <strong className="text-foreground">It&apos;s not GPT-5.</strong> A model that fits on
              a phone handles everyday questions well and struggles with long chains of reasoning.
            </li>
            <li>
              <strong className="text-foreground">The first chat takes a minute.</strong> It
              downloads a model first (each model is a separate download), so do it on Wi-Fi.
            </li>
            <li>
              <strong className="text-foreground">Older phones are slower.</strong> On a mid-range
              phone, replies stream at reading speed. Searching the web adds a few seconds while it
              reads the pages.
            </li>
            <li>
              <strong className="text-foreground">Android only for now.</strong> iPhone is on the
              list.
            </li>
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-24">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Questions people ask</h2>
        <Accordion type="single" collapsible className="mt-8">
          {faq.map((f) => (
            <AccordionItem key={f.q} value={f.q}>
              <AccordionTrigger className="text-left text-base font-semibold">{f.q}</AccordionTrigger>
              <AccordionContent className="text-base text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      {/* Final CTA */}
      <section className="border-t bg-muted/40">
        <div className="mx-auto max-w-3xl px-5 py-24 text-center">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Your questions are your business.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
            Try it for a week. Ask it the stuff you&apos;d never type into a cloud chatbot.
          </p>
          {cta.external ? (
            <Button asChild size="lg" className="mt-8 h-12 rounded-full px-7 text-base">
              <a href={cta.href} {...ctaProps}>
                {cta.label}
              </a>
            </Button>
          ) : (
            <WaitlistForm />
          )}
        </div>
      </section>
    </>
  );
}

function Cell({ value }: { value: string }) {
  if (value === "yes") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Check className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden /> Yes
      </span>
    );
  }
  if (value === "no") {
    return (
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        <X className="size-4" aria-hidden /> No
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground capitalize">
      <Minus className="size-4" aria-hidden /> {value}
    </span>
  );
}
