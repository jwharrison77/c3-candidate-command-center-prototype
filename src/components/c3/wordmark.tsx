import Link from "next/link";
import { Box } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * C³ wordmark. The superscript is visual only: the link's accessible name is
 * "C3 Candidate Command Center", and the visible text is hidden from assistive
 * tech. The superscript is drawn as <sup>3</sup> rather than the "³" glyph so the
 * visible label matches the accessible name exactly (WCAG 2.5.3 Label in Name),
 * which matters for speech-input users saying "click C3 Candidate Command Center".
 *
 * `onRail` renders light text for the Midnight navigation rail.
 */
export function Wordmark({ compact, onRail, className }: { compact?: boolean; onRail?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      aria-label="C3 Candidate Command Center"
      className={cn("inline-flex items-center gap-2.5 rounded-md", className)}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm"
      >
        <Box className="size-5" />
      </span>
      {!compact ? (
        <span aria-hidden="true" className={cn("grid leading-tight", onRail && "rail-collapsed:hidden")}>
          <span className={cn("text-lg font-bold tracking-tight", onRail && "text-rail-fg")}>
            C<sup className={onRail ? "text-rail-accent" : "text-brand"}>3</sup>
          </span>{" "}
          <span className={cn("text-xs font-medium whitespace-nowrap", onRail ? "text-rail-muted" : "text-muted-foreground")}>
            Candidate Command Center
          </span>
        </span>
      ) : null}
    </Link>
  );
}
