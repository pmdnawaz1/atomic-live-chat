import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "grid size-8 place-items-center rounded-full bg-primary text-primary-foreground",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="currentColor">
        <path d="M12 2.5c.6 3.9 1.9 6.4 3.7 7.8 1.4 1.1 3.2 1.6 5.8 1.7-2.6.1-4.4.6-5.8 1.7-1.8 1.4-3.1 3.9-3.7 7.8-.6-3.9-1.9-6.4-3.7-7.8C6.9 12.6 5.1 12.1 2.5 12c2.6-.1 4.4-.6 5.8-1.7C10.1 8.9 11.4 6.4 12 2.5z" />
      </svg>
    </span>
  );
}
