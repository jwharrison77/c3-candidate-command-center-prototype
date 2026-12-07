import { addDays, format, startOfWeek } from "date-fns";
import { findStage } from "@/lib/derive";
import { STAGE_GROUPS, STAGE_IDS, type C3Document, type Opportunity } from "@/lib/schema";
import { computeReport, plural, summarize, weekKey, type ReportResult, type ReportRow } from "@/lib/ai/tools/report";

/**
 * Ready-made reports for the Reports page. Every number is computed here,
 * and they render with the same ReportView as chat-built reports. Where a
 * report can be expressed as a build_report spec it reuses computeReport, so
 * it can also be pinned to Today.
 */

export const BUILTIN_REPORTS = [
  { id: "pipeline-by-group", title: "Pipeline by stage group" },
  { id: "response-by-source", title: "Response rate by source" },
  { id: "response-by-resume", title: "Response rate by resume version" },
  { id: "days-in-active", title: "Average days in each Active stage" },
  { id: "interviews-per-week", title: "Interviews per week, last 8 weeks" },
  { id: "offers-outcomes", title: "Offers and outcomes" },
] as const;

export type BuiltinId = (typeof BUILTIN_REPORTS)[number]["id"];

const GROUP_NAMES = { prospecting: "Prospecting", active: "Active", placed: "Placed", closed: "Closed" } as const;

export function builtinReport(doc: C3Document, id: BuiltinId, now: Date): ReportResult {
  switch (id) {
    case "pipeline-by-group": {
      const rows: ReportRow[] = STAGE_GROUPS.map((g) => {
        const n = doc.opportunities.filter((o) => findStage(doc, o.stageId)?.group === g).length;
        return { label: GROUP_NAMES[g], value: n, n };
      });
      return {
        chart: "bar",
        title: "Pipeline by stage group",
        unit: "count",
        groupLabel: "Stage Group",
        valueLabel: "Opportunities",
        rows,
        summary: summarize(rows, "count"),
        method: "Count of every opportunity, by the group its current stage belongs to.",
        recordIds: doc.opportunities.map((o) => o.id),
      };
    }
    case "response-by-source":
      return { ...computeReport(doc, { metric: "response_rate", groupBy: "source" }, now), title: "Response rate by source" };
    case "response-by-resume":
      return { ...computeReport(doc, { metric: "response_rate", groupBy: "resume_version" }, now), title: "Response rate by resume version" };
    case "days-in-active": {
      const all = computeReport(doc, { metric: "avg_days_in_stage", groupBy: "stage" }, now);
      const active = new Set(doc.workspace.stageConfig.stages.filter((s) => s.group === "active").map((s) => s.name));
      const rows = all.rows.filter((r) => active.has(r.label));
      const ids = doc.opportunities.filter((o) => findStage(doc, o.stageId)?.group === "active").map((o) => o.id);
      return { ...all, spec: undefined, title: "Average days in each Active stage", rows, summary: summarize(rows, "days"), recordIds: ids };
    }
    case "interviews-per-week": {
      const first = startOfWeek(addDays(now, -7 * 7), { weekStartsOn: 1 });
      const weeks = Array.from({ length: 8 }, (_, i) => weekKey(addDays(first, i * 7)));
      const counts = new Map(weeks.map((w) => [w, 0]));
      const used: string[] = [];
      for (const iv of doc.interviews) {
        const k = weekKey(new Date(iv.start));
        if (!counts.has(k) || Date.parse(iv.start) > now.getTime()) continue;
        counts.set(k, counts.get(k)! + 1);
        used.push(iv.opportunityId);
      }
      const rows = weeks.map((w) => ({ label: `Week of ${format(new Date(`${w}T00:00:00`), "MMM d")}`, value: counts.get(w)!, n: counts.get(w)! }));
      const total = rows.reduce((a, r) => a + r.value, 0);
      const busiest = [...rows].sort((a, b) => b.value - a.value)[0];
      return {
        chart: "line",
        title: "Interviews per week, last 8 weeks",
        unit: "count",
        groupLabel: "Week",
        valueLabel: "Interviews",
        rows,
        summary: total
          ? `${plural(total, "interview")} in the last 8 weeks. The busiest was the ${busiest.label.replace(/^Week/, "week")}, with ${busiest.value}.`
          : "No interviews in the last 8 weeks.",
        method: "Interviews that have started, by the week (Monday to Sunday) they took place. Upcoming interviews aren't counted.",
        recordIds: [...new Set(used)],
      };
    }
    case "offers-outcomes": {
      const reached = doc.opportunities.filter((o) => reachedOffer(doc, o));
      const outcome = (o: Opportunity) =>
        o.stageId === STAGE_IDS.offer
          ? "Still deciding"
          : findStage(doc, o.stageId)?.group === "placed"
            ? "Accepted"
            : o.stageId === STAGE_IDS.rejected
              ? "Rejected or rescinded"
              : "Declined or closed";
      const labels = ["Still deciding", "Accepted", "Declined or closed", "Rejected or rescinded"];
      const rows = labels.map((label) => {
        const n = reached.filter((o) => outcome(o) === label).length;
        return { label, value: n, n };
      });
      return {
        chart: "bar",
        title: "Offers and outcomes",
        unit: "count",
        groupLabel: "Outcome",
        valueLabel: "Offers",
        rows,
        summary: reached.length
          ? `${plural(reached.length, "offer")} in all. ${rows.find((r) => r.label === "Accepted")!.value} accepted.`
          : "No offers recorded yet.",
        method: "Opportunities that logged an offer or reached the Offer stage or later, by where they are now.",
        recordIds: reached.map((o) => o.id),
      };
    }
  }
}

/** Reached an offer: an offer event, or the Offer stage or later. */
export function reachedOffer(doc: C3Document, o: Opportunity): boolean {
  if (o.stageId === STAGE_IDS.offer || findStage(doc, o.stageId)?.group === "placed") return true;
  return doc.events.some((e) => e.opportunityId === o.id && e.type === "offer");
}
