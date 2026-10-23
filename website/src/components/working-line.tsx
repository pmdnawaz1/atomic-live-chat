"use client";

import { BookOpen, Globe, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

type Stage = {
  key: string;
  text: string;
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
};

const STAGES: Stage[] = [
  { key: "search", text: "Searching the web…", Icon: Globe },
  { key: "read", text: "Reading sources…", Icon: BookOpen },
  { key: "answer", text: "Answering…", Icon: Sparkles },
];

const INTERVAL_MS = 2400;

/**
 * WorkingIndicator port for the site: a cycling set of stage labels with an
 * icon. The first render shows the first stage so server and client agree,
 * and screen readers hear "Working" once instead of every verb swap.
 */
export function WorkingLine({ intervalMs = INTERVAL_MS }: { intervalMs?: number } = {}) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (STAGES.length <= 1) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % STAGES.length), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);

  const stage = STAGES[index];
  const Icon = stage.Icon;

  return (
    <span role="status" aria-label="Working" className="inline-flex items-center gap-1.5">
      <Icon className="size-3.5 text-[#b4b4b4]" aria-hidden />
      <span className="text-xs text-[#b4b4b4] animate-in fade-in" key={stage.key}>
        {stage.text}
      </span>
    </span>
  );
}
