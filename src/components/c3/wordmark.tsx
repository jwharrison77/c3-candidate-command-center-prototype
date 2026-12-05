import Link from "next/link";
import { Box } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * C³ wordmark. The superscript is visual only: the link's accessible name is
 * "C3 Candidate Command Center", and the visible text is hidden from assistive
 * tech. The superscript is drawn as <sup>3</sup> rather than the "³" glyph so the
 * visible label matches the accessible name exactly (WCAG 2.5.3 Label in Name),
 * which matters for speech-input users saying "click C3 Candidate Command Center".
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
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
      >
        <Box className="size-5" />
      </span>
      {!compact ? (
        <span aria-hidden="true" className="grid leading-tight">
          <span className="text-base font-bold">
            C<sup className="text-brand">3</sup>
          </span>{" "}
          <span className="text-xs text-muted-foreground">Candidate Command Center</span>
        </span>
      ) : null}
    </Link>
  );
}
