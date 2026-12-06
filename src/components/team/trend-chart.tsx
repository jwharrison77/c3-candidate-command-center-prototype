"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { MonthlyStat } from "@/lib/team/schema";
import { cn } from "@/lib/utils";

/**
 * Twelve months of one measure as bars: hires, or average days to fill.
 * The two have different scales, so they're never drawn on one chart; a
 * toggle switches between them. One series, so no legend: the title names it.
 * Hovering a bar shows its value, the latest month is labelled directly, and
 * Show as Table gives the same numbers to keyboard and screen reader users.
 */

type Measure = "hires" | "avgDaysToFill";
const MEASURES: Record<Measure, { title: string; unit: string; button: string }> = {
  hires: { title: "Hires per month", unit: "hires", button: "Hires" },
  avgDaysToFill: { title: "Average days to fill", unit: "days", button: "Days to Fill" },
};

const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short" });
const longMonthFmt = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const monthDate = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1);

/** A round axis top a little above the largest value. */
function niceMax(max: number): number {
  const step = max <= 10 ? 2 : max <= 25 ? 5 : 10;
  return Math.max(step, Math.ceil((max * 1.1) / step) * step);
}

export function TrendChart({ history }: { history: MonthlyStat[] }) {
  const [measure, setMeasure] = useState<Measure>("hires");
  const [table, setTable] = useState(false);
  const values = history.map((h) => h[measure]);
  const max = niceMax(Math.max(...values));
  const ticks = [0, max / 2, max];
  const meta = MEASURES[measure];
  const last = history[history.length - 1];
  const first = history[0];
  const summary = `${meta.title}, ${longMonthFmt.format(monthDate(first.month))} to ${longMonthFmt.format(monthDate(last.month))}. Latest: ${last[measure]} ${meta.unit} this month so far.`;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Measure" className="inline-flex rounded-lg bg-muted p-1">
          {(Object.keys(MEASURES) as Measure[]).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={measure === m}
              onClick={() => setMeasure(m)}
              className={cn("min-h-11 rounded-md px-3 text-sm font-medium", measure === m ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}
            >
              {MEASURES[m].button}
            </button>
          ))}
        </div>
        <Button variant="outline" size="lg" aria-pressed={table} onClick={() => setTable((t) => !t)}>
          {table ? "Show as Chart" : "Show as Table"}
        </Button>
      </div>

      <h3 className="font-semibold">{meta.title}</h3>

      {table ? (
        <table className="w-full text-left">
          <caption className="sr-only">{meta.title}</caption>
          <thead>
            <tr className="border-b text-sm text-muted-foreground">
              <th scope="col" className="py-2 font-medium">Month</th>
              <th scope="col" className="py-2 text-right font-medium">Hires</th>
              <th scope="col" className="py-2 text-right font-medium">Avg Days to Fill</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h, i) => (
              <tr key={h.month} className="border-b last:border-0">
                <th scope="row" className="py-2 font-normal">
                  {longMonthFmt.format(monthDate(h.month))}
                  {i === history.length - 1 ? <span className="text-muted-foreground"> (so far)</span> : null}
                </th>
                <td className="tabular py-2 text-right">{h.hires}</td>
                <td className="tabular py-2 text-right">{h.avgDaysToFill}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <figure className="grid gap-2">
          <div role="img" aria-label={summary} className="relative grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            {/* Y axis labels, recessive. */}
            <div aria-hidden="true" className="relative h-48 w-7 text-right text-sm text-muted-foreground">
              {ticks.map((t) => (
                <span key={t} className="tabular absolute right-0 -translate-y-1/2" style={{ top: `${100 - (t / max) * 100}%` }}>
                  {t}
                </span>
              ))}
            </div>
            <div className="relative h-48">
              {ticks.map((t) => (
                <div key={t} aria-hidden="true" className="absolute inset-x-0 border-t border-border" style={{ top: `${100 - (t / max) * 100}%` }} />
              ))}
              <ol className="absolute inset-0 flex items-end gap-0.5">
                {history.map((h, i) => {
                  const v = h[measure];
                  const isLast = i === history.length - 1;
                  return (
                    <li key={h.month} className="group relative flex h-full flex-1 items-end">
                      <div className="w-full rounded-t-[4px] bg-insight group-hover:opacity-80" style={{ height: `${(v / max) * 100}%` }} />
                      {isLast ? (
                        <span aria-hidden="true" className="tabular absolute inset-x-0 text-center text-sm font-semibold" style={{ bottom: `calc(${(v / max) * 100}% + 4px)` }}>
                          {v}
                        </span>
                      ) : null}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-popover px-2 py-1 text-sm whitespace-nowrap text-popover-foreground shadow-md ring-1 ring-border group-hover:block"
                      >
                        {longMonthFmt.format(monthDate(h.month))}: {v} {meta.unit}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
            <div aria-hidden="true" />
            <ol aria-hidden="true" className="flex gap-0.5 text-sm text-muted-foreground">
              {history.map((h, i) => (
                // Every month from sm up; on phones every third, ending on the latest, so labels never collide.
                <li
                  key={h.month}
                  className={cn(
                    "min-w-0 flex-1 text-center whitespace-nowrap",
                    (history.length - 1 - i) % 3 !== 0 && "max-sm:invisible",
                    // The last label is wider than its narrow column on phones, so it lines up with the right edge instead of spilling past it.
                    i === history.length - 1 && "max-sm:text-right",
                  )}
                >
                  {monthFmt.format(monthDate(h.month))}
                </li>
              ))}
            </ol>
          </div>
          <figcaption className="text-sm text-muted-foreground">The latest month is still in progress.</figcaption>
        </figure>
      )}
    </div>
  );
}
