"use client";

import { useId, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ClipboardCopy, Pin, PinOff, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/lib/hooks";
import { reportCsv, type ReportResult } from "@/lib/ai/tools/report";
import { useC3 } from "@/lib/store/context";

/**
 * A report: a title, one sentence on the key finding, a chart, and a real
 * data table behind a visible toggle. The same renderer serves chat-built
 * reports and pinned reports on Today. Every number comes from computeReport.
 */

function fmt(v: number | null, unit: ReportResult["unit"]): string {
  if (v === null) return "No data";
  return unit === "percent" ? `${v}%` : unit === "days" ? `${v} ${v === 1 ? "day" : "days"}` : String(v);
}

export function ReportView({ report, headingLevel = 3, onPin, onUnpin }: { report: ReportResult; headingLevel?: 3 | 4; onPin?: () => void; onUnpin?: () => void }) {
  const { announce } = useC3();
  const reduced = useReducedMotion();
  const id = useId();
  const tableOnly = report.spec.chart === "table";
  const [showTable, setShowTable] = useState(tableOnly);
  const H = headingLevel === 3 ? "h3" : "h4";
  const data = report.rows.map((r) => ({ label: r.label, value: r.value ?? 0, shown: fmt(r.value, report.unit) }));
  const empty = report.rows.every((r) => r.value === null || r.n === 0);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reportCsv(report));
      announce("Copied as CSV");
    } catch {
      announce("Couldn't copy. Show the data table and select it instead.");
    }
  };

  return (
    <figure aria-labelledby={`${id}-t`} aria-describedby={`${id}-s`} className="grid min-w-0 gap-3 rounded-lg border bg-card p-4" data-report>
      <H id={`${id}-t`} className="font-semibold">
        {report.title}
      </H>
      <p id={`${id}-s`}>{report.summary}</p>

      {!tableOnly && !empty ? (
        // The chart repeats what the summary and table say, so it's hidden from screen readers; the table is the accessible version.
        <div aria-hidden="true" className="w-full min-w-0" style={{ height: report.spec.chart === "line" ? 224 : Math.max(120, data.length * 40 + 40) }}>
          <ResponsiveContainer width="100%" height="100%">
            {report.spec.chart === "line" ? (
              <LineChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fill: "var(--muted-foreground)", fontSize: 14 }} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval="preserveStartEnd" />
                <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 14 }} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                <Tooltip formatter={(_v, _n, item) => [item.payload.shown, report.valueLabel]} contentStyle={{ background: "var(--popover)", color: "var(--popover-foreground)", borderRadius: 8, border: "1px solid var(--border)" }} />
                <Line type="monotone" dataKey="value" stroke="var(--chart-accent)" strokeWidth={2} dot={{ r: 4, fill: "var(--chart-accent)", stroke: "var(--card)", strokeWidth: 2 }} isAnimationActive={!reduced} />
              </LineChart>
            ) : (
              // Horizontal bars, so long group names (resume versions, stages) stay readable.
              <BarChart data={data} layout="vertical" accessibilityLayer={false} margin={{ top: 4, right: 16, bottom: 4, left: 4 }}>
                <CartesianGrid horizontal={false} stroke="var(--border)" />
                <XAxis type="number" tick={{ fill: "var(--muted-foreground)", fontSize: 14 }} tickLine={false} axisLine={false} allowDecimals={false} domain={report.unit === "percent" ? [0, 100] : [0, "auto"]} />
                <YAxis type="category" dataKey="label" width={150} tick={{ fill: "var(--foreground)", fontSize: 14 }} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval={0} />
                <Tooltip cursor={{ fill: "var(--muted)" }} formatter={(_v, _n, item) => [item.payload.shown, report.valueLabel]} contentStyle={{ background: "var(--popover)", color: "var(--popover-foreground)", borderRadius: 8, border: "1px solid var(--border)" }} />
                <Bar dataKey="value" fill="var(--chart-accent)" radius={[0, 4, 4, 0]} maxBarSize={24} isAnimationActive={!reduced} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      ) : null}

      {showTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{report.title}</caption>
            <thead>
              <tr className="text-muted-foreground">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  {report.groupLabel}
                </th>
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  {report.valueLabel}
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  Based On
                </th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.label} className="border-t">
                  <th scope="row" className="py-1.5 pr-3 font-medium">
                    {r.label}
                  </th>
                  <td className="tabular py-1.5 pr-3">{fmt(r.value, report.unit)}</td>
                  <td className="py-1.5 text-muted-foreground">{r.detail ?? `${r.n}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <p className="text-sm text-muted-foreground">{report.method} Calculated by C3 from your data.</p>

      <div className="flex flex-wrap gap-2">
        {!tableOnly ? (
          <Button size="sm" variant="outline" aria-expanded={showTable} onClick={() => setShowTable(!showTable)}>
            <Table2 aria-hidden="true" />
            {showTable ? "Hide Data Table" : "Show Data Table"}
          </Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={copy}>
          <ClipboardCopy aria-hidden="true" />
          Copy as CSV
        </Button>
        {onPin ? (
          <Button size="sm" variant="outline" onClick={onPin}>
            <Pin aria-hidden="true" />
            Pin to Today
          </Button>
        ) : null}
        {onUnpin ? (
          <Button size="sm" variant="ghost" onClick={onUnpin}>
            <PinOff aria-hidden="true" />
            Unpin<span className="sr-only">: {report.title}</span>
          </Button>
        ) : null}
      </div>
    </figure>
  );
}
