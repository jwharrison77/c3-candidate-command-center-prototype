"use client";

import type { ReactNode } from "react";
import { AlarmClock, ArrowDownRight, ArrowUpRight, CalendarClock, CircleCheck, Hourglass, Pause, TriangleAlert, type LucideIcon } from "lucide-react";
import type { MonthlyStat } from "@/lib/team/schema";
import { MetricHelp } from "@/components/team/metric-help";
import { cn } from "@/lib/utils";

/**
 * Graph view of the dashboard metrics. Each chart uses the form that fits
 * its data: a stat tile with a 12-month sparkline (current period in the
 * accent, earlier months in a quiet context colour), ranked bars for the
 * pipeline, a meter for one ratio, and a tall segmented bar for one whole
 * split into statuses. Status fills always come with an icon and a label,
 * every chart has a text summary, and the table view gives every number.
 */

const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
const monthDate = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1);
export const monthLabel = (m: string) => monthFmt.format(monthDate(m));
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

/** Hover detail for a mark. Hidden from assistive tech: the summary and table carry the same numbers. */
function Tip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 rounded-md bg-popover px-2 py-1 text-sm whitespace-nowrap text-popover-foreground shadow-md ring-1 ring-border group-hover:block",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function ChartCard({ title, subtitle, help, className, children }: { title: string; subtitle?: string; help?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <figure className={cn("grid content-start gap-3 rounded-lg border bg-card p-4 shadow-xs md:p-5", className)}>
      <div className="flex items-start justify-between gap-2">
        <figcaption className="grid gap-0.5">
          <span className="font-semibold">{title}</span>
          {subtitle ? <span className="text-sm text-muted-foreground">{subtitle}</span> : null}
        </figcaption>
        {help ? <MetricHelp metric={title}>{help}</MetricHelp> : null}
      </div>
      {children}
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Stat tile with a sparkline
// ---------------------------------------------------------------------------

export function SparkTile({
  title,
  value,
  note,
  trend = "neutral",
  direction,
  history,
  measure,
  help,
  highlight,
  unit,
}: {
  title: string;
  help?: ReactNode;
  value: string;
  note: string;
  trend?: "good" | "bad" | "neutral";
  direction?: "up" | "down";
  history: MonthlyStat[];
  measure: "hires" | "avgDaysToFill";
  /** How many of the latest months are in the selected period. */
  highlight: number;
  unit: string;
}) {
  const values = history.map((h) => h[measure]);
  const max = Math.max(1, ...values);
  const Arrow = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : null;
  const summary = `${title}: ${value}. ${note}. Sparkline of the last ${history.length} months, with the selected ${highlight === 1 ? "month" : `${highlight} months`} highlighted.`;
  return (
    <ChartCard title={title} help={help}>
      <div className="flex items-end justify-between gap-4">
        <div className="grid gap-1">
          <span className="text-4xl font-semibold tracking-tight">{value}</span>
          <span
            className={cn(
              "flex items-center gap-1 text-sm font-medium",
              trend === "good" ? "text-up" : trend === "bad" ? "text-warn" : "text-muted-foreground",
            )}
          >
            {Arrow ? <Arrow aria-hidden="true" className="size-4 shrink-0" /> : null}
            {note}
          </span>
        </div>
      </div>
      <div role="img" aria-label={summary} className="flex h-14 items-end gap-0.5">
        {history.map((h, i) => {
          const current = i >= history.length - highlight;
          const v = h[measure];
          return (
            <div key={h.month} className="group relative flex h-full flex-1 items-end">
              <span
                className={cn(
                  "block w-full rounded-t-[3px] motion-safe:transition-[height,background-color] motion-safe:duration-500",
                  current ? "bg-chart-accent" : "bg-chart-context",
                  "group-hover:opacity-80",
                )}
                style={{ height: `${Math.max(4, (v / max) * 100)}%` }}
              />
              <Tip>
                {monthLabel(h.month)}: {v} {unit}
              </Tip>
            </div>
          );
        })}
      </div>
      <span aria-hidden="true" className="flex justify-between text-sm text-muted-foreground">
        <span>{monthLabel(history[0].month)}</span>
        <span>{monthLabel(history[history.length - 1].month)}</span>
      </span>
    </ChartCard>
  );
}

// ---------------------------------------------------------------------------
// Meter: one ratio
// ---------------------------------------------------------------------------

export function AcceptanceMeter({ accepted, declined, help }: { accepted: number; declined: number; help?: ReactNode }) {
  const answered = accepted + declined;
  const share = pct(accepted, answered);
  return (
    <ChartCard title="Offer acceptance" subtitle="Accepted out of offers answered" help={help}>
      {answered ? (
        <>
          <span className="text-4xl font-semibold tracking-tight">{share}%</span>
          <div
            role="meter"
            aria-label="Offer acceptance"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={share}
            aria-valuetext={`${share}%: ${accepted} accepted, ${declined} declined`}
            className="h-3 overflow-hidden rounded-full bg-chart-context"
          >
            <div className="h-full rounded-full bg-chart-accent motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${share}%` }} />
          </div>
          <span className="text-sm text-muted-foreground">
            {accepted} accepted, {declined} declined
          </span>
        </>
      ) : (
        <p className="text-muted-foreground">No offers answered yet.</p>
      )}
    </ChartCard>
  );
}

// ---------------------------------------------------------------------------
// Pipeline: ranked bars in stage order, with conversion
// ---------------------------------------------------------------------------

const STAGE_NAMES = { applied: "Applied", screening: "Screening", interviewing: "Interviewing", offer: "Offer" } as const;
type Stage = keyof typeof STAGE_NAMES;

export function pipelineRows(funnel: Record<Stage, number>) {
  const stages = Object.keys(STAGE_NAMES) as Stage[];
  return stages.map((k, i) => ({
    key: k,
    name: STAGE_NAMES[k],
    value: funnel[k],
    /** Share of the stage before, as a rough conversion. */
    conversion: i === 0 ? null : pct(funnel[k], funnel[stages[i - 1]]),
  }));
}

export function PipelineBars({ funnel, title, help }: { funnel: Record<Stage, number>; title: string; help?: ReactNode }) {
  const rows = pipelineRows(funnel);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const summary = `${title}: ${rows.map((r) => `${r.value} ${r.name}`).join(", ")}.`;
  return (
    <ChartCard title={title} subtitle="Active candidates by stage, with the share that reached each stage from the one before" className="sm:col-span-2" help={help}>
      <div role="img" aria-label={summary} className="grid gap-3">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3">
            <span className="grid text-sm leading-tight">
              <span className="font-medium">{r.name}</span>
              <span className="text-muted-foreground">{r.conversion === null ? "Start" : `${r.conversion}% of previous`}</span>
            </span>
            <span className="group relative flex items-center gap-2">
              <span
                className="block h-6 rounded-r-[4px] bg-chart-accent group-hover:opacity-80 motion-safe:transition-[width] motion-safe:duration-500"
                style={{ width: `${Math.max(r.value ? 2 : 0, (r.value / max) * 85)}%` }}
              />
              <span className="tabular text-sm font-semibold">{r.value}</span>
              <Tip className="left-6 translate-x-0">
                {r.name}: {r.value}
                {r.conversion === null ? "" : ` (${r.conversion}% of previous stage)`}
              </Tip>
            </span>
          </div>
        ))}
      </div>
    </ChartCard>
  );
}

// ---------------------------------------------------------------------------
// Tall segmented bar: one whole, split into statuses
// ---------------------------------------------------------------------------

export interface Part {
  key: string;
  label: string;
  value: number;
  icon: LucideIcon;
  fill: string;
  onFill: string;
}

export function SegmentedBar({
  title,
  subtitle,
  parts,
  unit,
  empty,
  help,
}: {
  title: string;
  subtitle?: string;
  help?: ReactNode;
  parts: Part[];
  unit: [string, string];
  empty: string;
}) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  const word = (n: number) => (n === 1 ? unit[0] : unit[1]);
  const summary = `${title}: ${total} ${word(total)}. ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}.`;
  return (
    <ChartCard title={title} subtitle={subtitle} help={help}>
      {total ? (
        <>
          <span className="text-4xl font-semibold tracking-tight">
            {total} <span className="text-base font-normal text-muted-foreground">{word(total)}</span>
          </span>
          <div role="img" aria-label={summary} className="flex h-7 gap-0.5">
            {shown.map((p) => {
              const share = pct(p.value, total);
              return (
                <div
                  key={p.key}
                  className={cn(
                    "group relative flex min-w-1 items-center rounded-[4px] px-2 motion-safe:transition-[flex-grow] motion-safe:duration-500",
                    p.fill,
                  )}
                  style={{ flexGrow: p.value, flexBasis: 0 }}
                >
                  {/* Print the share only where it fits comfortably. */}
                  {share >= 14 ? <span className={cn("tabular text-sm font-semibold", p.onFill)}>{share}%</span> : null}
                  <Tip>
                    {p.label}: {p.value} ({share}%)
                  </Tip>
                </div>
              );
            })}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {parts.map((p) => (
              <li key={p.key} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={cn("size-3 rounded-[3px]", p.fill)} />
                <p.icon aria-hidden="true" className="size-4 text-muted-foreground" />
                <span>
                  {p.label} <span className="tabular font-semibold">{p.value}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted-foreground">{empty}</p>
      )}
    </ChartCard>
  );
}

export const HEALTH_PARTS = {
  overdue: { label: "Past Target Start", icon: AlarmClock, fill: "bg-chart-risk", onFill: "text-chart-on-fill" },
  "at-risk": { label: "At Risk", icon: TriangleAlert, fill: "bg-chart-warn", onFill: "text-chart-on-warn" },
  "on-track": { label: "On Track", icon: CircleCheck, fill: "bg-chart-good", onFill: "text-chart-on-fill" },
  "on-hold": { label: "On Hold", icon: Pause, fill: "bg-chart-neutral", onFill: "text-chart-on-fill" },
} as const;

export const TASK_PARTS = {
  overdue: { label: "Overdue", icon: AlarmClock, fill: "bg-chart-risk", onFill: "text-chart-on-fill" },
  "this-week": { label: "Due This Week", icon: Hourglass, fill: "bg-chart-warn", onFill: "text-chart-on-warn" },
  later: { label: "Due Later", icon: CalendarClock, fill: "bg-chart-neutral", onFill: "text-chart-on-fill" },
  done: { label: "Done", icon: CircleCheck, fill: "bg-chart-good", onFill: "text-chart-on-fill" },
} as const;

export function partsFrom<K extends string>(counts: Record<K, number>, spec: Record<K, Omit<Part, "key" | "value">>): Part[] {
  return (Object.keys(spec) as K[]).map((k) => ({ key: k, value: counts[k], ...spec[k] }));
}

// ---------------------------------------------------------------------------
// Table view: the same numbers as the charts
// ---------------------------------------------------------------------------

export function DataTable({ caption, head, rows }: { caption: string; head: [string, ...string[]]; rows: (string | number)[][] }) {
  return (
    <div className="grid content-start gap-2 rounded-lg border bg-card p-4 md:p-5">
      <table className="w-full text-left">
        <caption className="pb-2 text-left font-semibold">{caption}</caption>
        <thead>
          <tr className="border-b text-sm text-muted-foreground">
            {head.map((h, i) => (
              <th key={h} scope="col" className={cn("py-2 font-medium", i > 0 && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r[0])} className="border-b last:border-0">
              {r.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="py-2 font-normal">
                    {c}
                  </th>
                ) : (
                  <td key={i} className="tabular py-2 text-right">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
