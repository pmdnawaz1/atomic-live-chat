import type { ReactNode } from "react";

/**
 * Long-form article typography without a plugin: semantic children styled
 * through the wrapper. Use <P>, <H2>, <List>, <Quote> and <Note> inside.
 */
export function Prose({ children }: { children: ReactNode }) {
  return <div className="space-y-5 text-lg leading-relaxed text-foreground/90">{children}</div>;
}

export function P({ children }: { children: ReactNode }) {
  return <p>{children}</p>;
}

export function H2({ children }: { children: ReactNode }) {
  return <h2 className="pt-4 text-2xl font-bold tracking-tight text-foreground">{children}</h2>;
}

export function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-6 marker:text-muted-foreground">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

export function Quote({ children }: { children: ReactNode }) {
  return (
    <blockquote className="border-l-2 border-muted-foreground/40 pl-4 text-muted-foreground italic">
      {children}
    </blockquote>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-muted/60 px-5 py-4 text-base">{children}</p>;
}

export function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-foreground">{children}</strong>;
}
