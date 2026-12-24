import { cn } from "@/lib/utils";

interface LogoMarkProps {
  className?: string;
  size?: number;
}

/**
 * Modern Atomic Live Chat brand mark.
 * Combines an on-device neural processor diamond with a protective shield geometry.
 */
export function LogoMark({ className, size = 32 }: LogoMarkProps) {
  return (
    <span
      className={cn(
        "relative grid place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-foreground via-foreground/95 to-foreground/80 text-background shadow-xs transition-transform duration-200 hover:scale-105",
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="size-[68%]"
      >
        {/* Outer Shield Chamfer */}
        <path
          d="M16 3L26 7.5V15C26 21.2 21.7 26.8 16 29C10.3 26.8 6 21.2 6 15V7.5L16 3Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          className="opacity-90"
        />
        {/* Inner Neural Node & Circuit Lines */}
        <circle cx="16" cy="15.5" r="3.2" fill="currentColor" />
        <path
          d="M16 8.5V12.3M16 18.7V22.5M9.5 15.5H12.8M19.2 15.5H22.5M11.5 11L13.8 13.3M18.2 17.7L20.5 20"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="16" cy="8.5" r="1.2" fill="currentColor" />
        <circle cx="22.5" cy="15.5" r="1.2" fill="currentColor" />
        <circle cx="16" cy="22.5" r="1.2" fill="currentColor" />
        <circle cx="9.5" cy="15.5" r="1.2" fill="currentColor" />
      </svg>
    </span>
  );
}
