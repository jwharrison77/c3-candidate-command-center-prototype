import { z } from "zod";
import { addDays, differenceInCalendarDays, format, startOfWeek } from "date-fns";
import { hasApplied, reachedScreening } from "@/lib/derive";
import { SOURCES, type C3Document, type Opportunity } from "@/lib/schema";

/**
 * Chat-built reports. The model only picks the spec; every number is computed
 * here from the person's own data. Never trust a number the model wrote.
 */

export const REPORT_METRICS = ["count", "response_rate", "avg_days_in_stage"] as const;
export const REPORT_GROUPS = ["stage", "source", "resume_version", "week"] as const;
export const REPORT_RANGES = ["all", "last_30_days", "last_90_days", "last_365_days"] as const;
export const REPORT_CHARTS = ["bar", "line", "table"] as const;

export const reportSpecSchema = z.object({
  metric: z.enum(REPORT_METRICS),
  groupBy: z.enum(REPORT_GROUPS),
  range: z.enum(REPORT_RANGES).default("all"),
  chart: z.enum(REPORT_CHARTS).default("bar"),
});
export type ReportSpec = z.output<typeof reportSpecSchema>;

export const METRIC_LABELS: Record<ReportSpec["metric"], string> = {
  count: "Opportunities",
  response_rate: "Response rate",
  avg_days_in_stage: "Average days open",
};
const GROUP_LABELS: Record<ReportSpec["groupBy"], string> = {
  stage: "stage",
  source: "source",
  resume_version: "resume version",
  week: "week added",
};
const RANGE_LABELS: Record<ReportSpec["range"], string> = {
  all: "all time",
  last_30_days: "the last 30 days",
  last_90_days: "the last 90 days",
  last_365_days: "the last year",
};

export interface ReportRow {
  label: string;
  /** null when there's nothing to measure (for example, no applications sent). */
  value: number | null;
  /** How many opportunities the value is based on. */
  n: number;
  /** e.g. "2 of 5 reached a screen". */
  detail?: string;
}

export interface ReportResult {
  /** The spec it was built from. Built-in reports that no spec can express have none, and can't be pinned. */
  spec?: ReportSpec;
  chart: ReportSpec["chart"];
  title: string;
  unit: "count" | "percent" | "days";
  /** Column heading for the group. */
  groupLabel: string;
  valueLabel: string;
  rows: ReportRow[];
  /** One sentence on the key finding, written by code. */
  summary: string;
  /** How the metric is measured, shown with the report. */
  method: string;
  /** Opportunities counted, for "Why am I seeing this?". */
  recordIds: string[];
}

function inRange(o: Opportunity, range: ReportSpec["range"], now: Date): boolean {
  if (range === "all") return true;
  const days = range === "last_30_days" ? 30 : range === "last_90_days" ? 90 : 365;
  return Date.parse(o.createdAt) >= addDays(now, -days).getTime();
}

function groupKeys(doc: C3Document, spec: ReportSpec, opps: Opportunity[]): { key: string; label: string }[] {
  switch (spec.groupBy) {
    case "stage":
      return doc.workspace.stageConfig.stages.filter((s) => !s.hidden || opps.some((o) => o.stageId === s.id)).map((s) => ({ key: s.id, label: s.name }));
    case "source":
      return SOURCES.map((s) => ({ key: s, label: s }));
    case "resume_version":
      return [...doc.resumeVersions.map((r) => ({ key: r.id, label: r.name })), { key: "", label: "No resume tagged" }];
    case "week": {
      const weeks = [...new Set(opps.map((o) => weekKey(new Date(o.createdAt))))].sort();
      return weeks.map((w) => ({ key: w, label: `Week of ${format(new Date(`${w}T00:00:00`), "MMM d")}` }));
    }
  }
}

export const weekKey = (d: Date) => format(startOfWeek(d, { weekStartsOn: 1 }), "yyyy-MM-dd");

function keyOf(o: Opportunity, spec: ReportSpec): string {
  switch (spec.groupBy) {
    case "stage":
      return o.stageId;
    case "source":
      return o.source;
    case "resume_version":
      return o.resumeVersionId ?? "";
    case "week":
      return weekKey(new Date(o.createdAt));
  }
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function computeReport(doc: C3Document, input: z.input<typeof reportSpecSchema>, now: Date): ReportResult {
  const spec = reportSpecSchema.parse(input);
  const opps = doc.opportunities.filter((o) => inRange(o, spec.range, now));
  const keys = groupKeys(doc, spec, opps);
  const byKey = new Map<string, Opportunity[]>(keys.map((k) => [k.key, []]));
  for (const o of opps) byKey.get(keyOf(o, spec))?.push(o);

  let rows: ReportRow[] = keys.map(({ key, label }) => {
    const group = byKey.get(key) ?? [];
    if (spec.metric === "count") return { label, value: group.length, n: group.length };
    if (spec.metric === "response_rate") {
      const applied = group.filter((o) => hasApplied(doc, o));
      const reached = applied.filter((o) => reachedScreening(doc, o)).length;
      return {
        label,
        value: applied.length ? Math.round((reached / applied.length) * 100) : null,
        n: applied.length,
        detail: applied.length ? `${reached} of ${plural(applied.length, "application")} reached a screen` : "No applications sent",
      };
    }
    const ages = group.map((o) => Math.max(0, differenceInCalendarDays(now, new Date(o.createdAt))));
    return {
      label,
      value: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null,
      n: ages.length,
      detail: ages.length ? `Across ${plural(ages.length, "opportunity", "opportunities")}` : "None",
    };
  });

  // Groups with nothing in them add noise, except stages, where an empty stage is information.
  if (spec.groupBy !== "stage") rows = rows.filter((r) => r.n > 0);

  const unit = spec.metric === "count" ? "count" : spec.metric === "response_rate" ? "percent" : "days";
  const title = `${METRIC_LABELS[spec.metric]} by ${GROUP_LABELS[spec.groupBy]}, ${RANGE_LABELS[spec.range]}`;
  const counted = spec.metric === "response_rate" ? opps.filter((o) => hasApplied(doc, o)) : opps;

  return {
    spec,
    chart: spec.chart,
    title,
    unit,
    groupLabel: GROUP_LABELS[spec.groupBy][0].toUpperCase() + GROUP_LABELS[spec.groupBy].slice(1),
    valueLabel: unit === "percent" ? "Response Rate (%)" : unit === "days" ? "Average Days Open" : "Opportunities",
    rows,
    summary: summarize(rows, unit),
    method:
      spec.metric === "response_rate"
        ? "Response rate: of the applications sent, the share that reached a recruiter screen or further. Groups with no applications show no rate."
        : spec.metric === "avg_days_in_stage"
          ? "C3 doesn't record the date of each stage change, so this is the average number of days since each opportunity was added, grouped by where it is now."
          : "Count of opportunities added in the range.",
    recordIds: counted.map((o) => o.id),
  };
}

function fmt(v: number, unit: ReportResult["unit"]): string {
  return unit === "percent" ? `${v}%` : unit === "days" ? plural(v, "day") : String(v);
}

/** One sentence on the key finding. Written by code, never the model. */
export function summarize(rows: ReportRow[], unit: ReportResult["unit"]): string {
  const measured = rows.filter((r): r is ReportRow & { value: number } => r.value !== null);
  if (!measured.length) return "There isn't enough data in this range to measure yet.";
  if (unit === "count") {
    const total = measured.reduce((a, r) => a + r.value, 0);
    const top = [...measured].sort((a, b) => b.value - a.value)[0];
    return `${plural(total, "opportunity", "opportunities")} in all. The largest group is ${top.label}, with ${top.value}.`;
  }
  const sorted = [...measured].sort((a, b) => b.value - a.value);
  const top = sorted[0];
  const low = sorted[sorted.length - 1];
  if (sorted.length === 1 || top.value === low.value) return `${top.label}: ${fmt(top.value, unit)}.`;
  const word = unit === "percent" ? "highest" : "longest";
  const lowWord = unit === "percent" ? "lowest" : "shortest";
  return `${top.label} is ${word} at ${fmt(top.value, unit)}${top.n ? ` (${plural(top.n, "opportunity", "opportunities")})` : ""}. ${low.label} is ${lowWord} at ${fmt(low.value, unit)}.`;
}

/** Comma-separated values for "Copy as CSV". */
export function reportCsv(r: ReportResult): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [[r.groupLabel, r.valueLabel, "Based On", "Detail"].map(esc).join(",")];
  for (const row of r.rows) lines.push([row.label, row.value === null ? "" : String(row.value), String(row.n), row.detail ?? ""].map(esc).join(","));
  return lines.join("\n");
}
