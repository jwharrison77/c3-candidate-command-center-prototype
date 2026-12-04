import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * C³ wordmark. The superscript is visual only: the link's accessible name is
 * "C3 Candidate Command Center" and the ³ glyph is hidden from assistive tech.
 */
export function Wordmark({ compact, className }: { compact?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      aria-label="C3 Candidate Command Center"
      className={cn("inline-flex items-center gap-2 rounded-md", className)}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-lg font-bold text-primary-foreground"
      >
        C<span className="-mt-2 text-xs">³</span>
      </span>
      {!compact ? (
        <span aria-hidden="true" className="grid leading-tight">
          <span className="text-base font-bold">
            C<sup className="text-brand">³</sup>
          </span>
          <span className="text-xs text-muted-foreground">Candidate Command Center</span>
        </span>
      ) : null}
    </Link>
  );
}
