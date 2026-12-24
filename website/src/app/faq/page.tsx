import type { Metadata } from "next";
import Link from "next/link";
import { HelpCircle, ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { JsonLd } from "@/components/json-ld";
import { faq } from "@/lib/faq";

export const metadata: Metadata = {
  alternates: { canonical: "/faq/" },
  title: "Frequently asked questions",
  description:
    "Answers to common questions about on-device AI models, offline execution, search grounding, security keystore, and hardware support.",
};

export default function FaqPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faq.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }}
      />

      <div className="mx-auto max-w-4xl px-5 py-16">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <HelpCircle className="size-4 text-primary" />
            Knowledge Base & Support
          </div>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
            Frequently Asked Questions
          </h1>
          <p className="mt-4 text-lg text-muted-foreground">
            Everything you need to know about how Atomic Live Chat runs on your device, handles
            search requests, and keeps your private data encrypted.
          </p>
        </div>

        {/* Accordion FAQ List */}
        <div className="mt-12">
          <Accordion type="single" collapsible className="w-full">
            {faq.map((f, idx) => (
              <AccordionItem key={f.q} value={`item-${idx}`} className="py-2">
                <AccordionTrigger className="text-left text-lg font-semibold hover:no-underline hover:text-primary">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="text-base text-muted-foreground leading-relaxed">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>

        {/* Help Banner */}
        <div className="mt-16 rounded-3xl border bg-muted/20 p-8 text-center sm:p-10">
          <ShieldCheck className="mx-auto size-10 text-primary" />
          <h2 className="mt-4 text-2xl font-bold">Still have questions?</h2>
          <p className="mx-auto mt-2 max-w-lg text-muted-foreground">
            Read our transparent, plain-English privacy policy, or explore how we compare with
            cloud assistants.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild variant="outline" className="rounded-full px-6">
              <Link href="/privacy">Read Privacy Policy</Link>
            </Button>
            <Button asChild className="rounded-full px-6">
              <Link href="/download">
                Get the App <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
