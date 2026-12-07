"use client";

import { useState } from "react";
import { Field, NativeSelect } from "@/components/c3/field";
import { ReportView } from "@/components/c3/ask/report-view";
import { useAi } from "@/lib/ai/context";
import { REPORT_CHARTS, REPORT_GROUPS, REPORT_METRICS, REPORT_RANGES, computeReport, type ReportSpec } from "@/lib/ai/tools/report";
import { BUILTIN_REPORTS, builtinReport } from "@/lib/reports/builtin";
import { useC3, useDoc, useNow } from "@/lib/store/context";

const MEASURE_LABELS: Record<ReportSpec["metric"], string> = { count: "Count", response_rate: "Response Rate", avg_days_in_stage: "Average Days in Stage" };
const GROUP_LABELS: Record<ReportSpec["groupBy"], string> = { stage: "Stage", source: "Source", resume_version: "Resume Version", week: "Week Added" };
const CHART_LABELS: Record<ReportSpec["chart"], string> = { bar: "Bar", line: "Line", table: "Table" };
const RANGE_LABELS: Record<ReportSpec["range"], string> = {
  all: "All Time",
  last_30_days: "Last 30 Days",
  last_90_days: "Last 90 Days",
  last_365_days: "Last Year",
};

/**
 * Built-in reports plus a no-AI builder. The builder makes the same spec Ask
 * C3's build_report uses, and renders it with the same ReportView, so a
 * report built by hand and one built in chat are identical.
 */
export function ReportsView() {
  const doc = useDoc();
  const now = useNow();
  const ai = useAi();
  const { announce } = useC3();
  const [spec, setSpec] = useState<ReportSpec>({ metric: "count", groupBy: "stage", range: "all", chart: "bar" });
  if (!doc) return null;

  const update = (patch: Partial<ReportSpec>) => {
    setSpec((s) => ({ ...s, ...patch }));
    announce("Report updated");
  };
  const pin = (s: ReportSpec) => announce(ai.pin(s) ? "Pinned to Today" : "You can pin up to 4 reports. Unpin one on Today first.");
  const custom = computeReport(doc, spec, now);

  return (
    <div className="grid gap-10">
      <div className="grid gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Reports</h1>
        <p className="text-muted-foreground">Every number is calculated by C3 from your own data. Nothing here uses AI.</p>
      </div>

      <section aria-labelledby="builder-h" className="grid gap-5">
        <div className="grid gap-1">
          <h2 id="builder-h" className="text-xl font-semibold tracking-tight">
            Build a report
          </h2>
          <p className="text-sm text-muted-foreground">Choose what to measure and how to group it. The report updates as you choose.</p>
        </div>
        <form className="field-grid grid gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()} aria-label="Report options">
          <Field label="Measure">
            {(p) => (
              <NativeSelect {...p} value={spec.metric} onChange={(e) => update({ metric: e.target.value as ReportSpec["metric"] })}>
                {REPORT_METRICS.map((m) => (
                  <option key={m} value={m}>
                    {MEASURE_LABELS[m]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Group By">
            {(p) => (
              <NativeSelect {...p} value={spec.groupBy} onChange={(e) => update({ groupBy: e.target.value as ReportSpec["groupBy"] })}>
                {REPORT_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {GROUP_LABELS[g]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Chart">
            {(p) => (
              <NativeSelect {...p} value={spec.chart} onChange={(e) => update({ chart: e.target.value as ReportSpec["chart"] })}>
                {REPORT_CHARTS.map((c) => (
                  <option key={c} value={c}>
                    {CHART_LABELS[c]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Date Range">
            {(p) => (
              <NativeSelect {...p} value={spec.range} onChange={(e) => update({ range: e.target.value as ReportSpec["range"] })}>
                {REPORT_RANGES.map((r) => (
                  <option key={r} value={r}>
                    {RANGE_LABELS[r]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </form>
        {/* Keyed by spec, so the data table toggle starts fresh for each new report. */}
        <div data-custom-report>
          <ReportView key={JSON.stringify(spec)} report={custom} onPin={() => pin(spec)} />
        </div>
      </section>

      <section aria-labelledby="builtin-h" className="grid gap-5">
        <h2 id="builtin-h" className="text-xl font-semibold tracking-tight">
          Built-in reports
        </h2>
        <div className="grid gap-6 xl:grid-cols-2">
          {BUILTIN_REPORTS.map((r) => {
            const report = builtinReport(doc, r.id, now);
            return (
              <div key={r.id} className="min-w-0" data-builtin={r.id}>
                <ReportView report={report} onPin={report.spec ? () => pin(report.spec!) : undefined} />
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
