"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { site } from "@/lib/site";

/**
 * Beta signup without a backend: validates the address, then opens the
 * visitor's mail app with a ready-to-send signup email. No data touches our
 * servers (there are none) — consistent with the no-trackers promise.
 * Upgrade path: point onSubmit at a form provider and this component's
 * validation + confirmation states stay as they are.
 */
export function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("That doesn't look like an email address.");
      return;
    }
    setError(null);
    const subject = encodeURIComponent("Beta waitlist signup");
    const body = encodeURIComponent(
      `Please add me to the ${site.name} beta.\n\nMy email: ${value}\nMy phone: `,
    );
    window.location.href = `mailto:${site.contactEmail}?subject=${subject}&body=${body}`;
    setSent(true);
  }

  if (sent) {
    return (
      <div
        role="status"
        className="mx-auto mt-8 flex max-w-md items-start gap-3 rounded-2xl border bg-background p-5 text-left"
      >
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-600" aria-hidden />
        <p className="text-base">
          Your mail app should have opened with the signup ready to send. If it didn&apos;t,
          email <span className="font-medium">{email.trim()}</span> to{" "}
          <a className="underline" href={`mailto:${site.contactEmail}`}>
            {site.contactEmail}
          </a>{" "}
          yourself.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mx-auto mt-8 max-w-md">
      <div className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="waitlist-email" className="sr-only">
          Email address
        </label>
        <input
          id="waitlist-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={error !== null}
          aria-describedby={error ? "waitlist-error" : undefined}
          className="h-12 flex-1 rounded-full border border-input bg-background px-5 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button type="submit" size="lg" className="h-12 rounded-full px-7 text-base">
          Join the beta
        </Button>
      </div>
      {error ? (
        <p id="waitlist-error" role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          One email when the beta opens. Nothing else, ever.
        </p>
      )}
    </form>
  );
}
