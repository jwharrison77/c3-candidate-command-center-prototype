"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlarmClock,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CircleCheck,
  ClipboardCheck,
  Flame,
  Pause,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { CompliancePill, DuePill, formatDay, formatLongDay, SectionCard, WorkerPill } from "@/components/team/parts";
import { TrendChart } from "@/components/team/trend-chart";
import { useC3 } from "@/lib/store/context";
import {
  attentionItems,
  hiringNeeds,
  openings,
  PERIOD_LABELS,
  PERIODS,
  periodMetrics,
  teamMetrics,
  upcomingCompliance,
  type Period,
  type ReqHealth,
} from "@/lib/team/derive";
import { OWNER_LABELS } from "@/lib/team/onboarding";
import type { Priority } from "@/lib/team/schema";
import { useTeam } from "@/lib/team/store";
import { cn } from "@/lib/utils";

const HEALTH: Record<ReqHealth, { tone: "stale" | "hold" | "win" | "chip"; icon: LucideIcon; label: string }> = {
  overdue: { tone: "stale", icon: AlarmClock, label: "Past Target Start" },
  "at-risk": { tone: "hold", icon: TriangleAlert, label: "At Risk" },
  "on-track": { tone: "win", icon: CircleCheck, label: "On Track" },
  "on-hold": { tone: "chip", icon: Pause, label: "On Hold" },
  filled: { tone: "win", icon: CircleCheck, label: "Filled" },
};

const PRIORITY: Record<Priority, string> = { critical: "Critical", high: "High Priority", normal: "Normal Priority" };

/** The arrow shows the direction; the colour and words say whether that's good. */
function Metric({ label, value, note, trend, direction }: { label: string; value: string; note: string; trend?: "good" | "bad" | "neutral"; direction?: "up" | "down" }) {
  const Icon = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : trend === "bad" ? TriangleAlert : null;
  return (
    <div className="grid content-start gap-1 rounded-lg border bg-card p-4 shadow-xs md:p-5">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="tabular text-3xl font-semibold tracking-tight md:text-4xl">{value}</dd>
      <dd className={cn("flex items-center gap-1 text-sm font-medium", trend === "good" ? "text-up" : trend === "bad" ? "text-warn" : "text-muted-foreground")}>
        {Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" /> : null}
        <span>{note}</span>
      </dd>
    </div>
  );
}

/** "12 more than the period before" style note, with whether that's good. */
function change(
  current: number | null,
  previous: number | null,
  unit: string,
  lowerIsBetter = false,
): { note: string; trend: "good" | "bad" | "neutral"; direction?: "up" | "down" } {
  if (current === null || previous === null) return { note: "No earlier period to compare", trend: "neutral" };
  const diff = current - previous;
  if (diff === 0) return { note: "Same as the period before", trend: "neutral" };
  const better = lowerIsBetter ? diff < 0 : diff > 0;
  return {
    note: `${Math.abs(diff)} ${unit} ${diff > 0 ? "more" : "fewer"} than the period before${better ? ", an improvement" : ""}`,
    trend: better ? "good" : "bad",
    direction: diff > 0 ? "up" : "down",
  };
}

export function TeamDashboardView() {
  const { doc, today, toggleCompliance } = useTeam();
  const { announce } = useC3();
  const [period, setPeriod] = useState<Period>("quarter");
  const [showAll, setShowAll] = useState(false);
  if (!doc) return <p className="text-sm text-muted-foreground" role="status">Loading the Hiring Team demo…</p>;

  const attention = attentionItems(doc, today);
  const shown = showAll ? attention : attention.slice(0, 6);
  const m = teamMetrics(doc, today);
  const pm = periodMetrics(doc.history, period);
  const hiresChange = change(pm.hires, pm.previousHires, pm.hires === 1 ? "hire" : "hires");
  const fillChange = change(pm.avgDaysToFill, pm.previousAvgDaysToFill, "days", true);
  const needs = hiringNeeds(doc, today);
  const compliance = upcomingCompliance(doc, today);

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">Hiring dashboard</h1>
          <p className="text-muted-foreground">{doc.company}: what needs attention today, this week and this quarter.</p>
        </div>
        <Button asChild variant="outline" size="lg">
          <Link href="/team/onboarding/">
            <ClipboardCheck aria-hidden="true" />
            Go to Onboarding
          </Link>
        </Button>
      </div>

      <SectionCard
        id="attention"
        title="Needs attention"
        description="Overdue and due in the next 7 days, across onboarding and team compliance. Compliance items carry legal deadlines."
      >
        {attention.length ? (
          <>
            <ul className="grid gap-2">
              {shown.map((a) => (
                <li key={`${a.source}-${a.id}`} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="grid min-w-0 gap-0.5">
                    <Link href={a.href} className="inline-flex min-h-11 w-fit items-center font-medium underline-offset-4 hover:underline">
                      {a.title}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {a.context} · {formatDay(a.dueDate)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <DuePill status={a.status} dueDate={a.dueDate} today={today} />
                    {a.compliance ? <CompliancePill /> : null}
                  </div>
                </li>
              ))}
            </ul>
            {attention.length > 6 ? (
              <Button variant="outline" size="lg" className="w-fit" onClick={() => setShowAll((s) => !s)}>
                {showAll ? "Show Fewer" : `Show All ${attention.length}`}
              </Button>
            ) : null}
          </>
        ) : (
          <div className="grid gap-1">
            <p className="font-medium">Nothing due this week</p>
            <p className="text-muted-foreground">Onboarding tasks and compliance dates appear here a week before they&apos;re due.</p>
          </div>
        )}
      </SectionCard>

      <section aria-labelledby="metrics-h" className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="metrics-h" className="text-xl font-semibold tracking-tight">
            Metrics
          </h2>
          <div role="group" aria-label="Period for hires and time to fill" className="inline-flex flex-wrap rounded-lg bg-muted p-1">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={period === p}
                onClick={() => setPeriod(p)}
                className={cn("min-h-11 rounded-md px-3 text-sm font-medium", period === p ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}
              >
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Metric label={`Hires, ${PERIOD_LABELS[period]}`} value={String(pm.hires)} {...hiresChange} />
          <Metric label={`Avg Days to Fill, ${PERIOD_LABELS[period]}`} value={pm.avgDaysToFill === null ? "None" : String(pm.avgDaysToFill)} {...fillChange} />
          <Metric label="Open Positions" value={String(m.openings)} note={`Across ${m.openReqs} open requisitions`} />
          <Metric label="Offer Acceptance" value={m.offerAcceptance === null ? "None" : `${m.offerAcceptance}%`} note="Accepted out of offers answered" />
          <Metric label="Starting in 14 Days" value={String(m.startingSoon)} note="Employees and contractors" />
          <Metric
            label="Overdue Onboarding and Compliance"
            value={String(m.overdueAll)}
            note={m.overdueCompliance ? `${m.overdueCompliance} with a legal deadline` : "None with a legal deadline"}
            trend={m.overdueCompliance ? "bad" : "neutral"}
          />
        </dl>
        <div className="grid gap-2 rounded-lg border bg-card p-4 md:p-5">
          <h3 className="font-semibold">Pipeline across open requisitions</h3>
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
            {(["applied", "screening", "interviewing", "offer"] as const).map((k, i) => (
              <li key={k} className="flex items-center gap-2">
                {i > 0 ? <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" /> : null}
                <span className="rounded-lg bg-surface px-3 py-2">
                  <span className="tabular font-semibold">{m.funnel[k]}</span> <span className="text-sm text-muted-foreground">{k === "applied" ? "Applied" : k === "screening" ? "Screening" : k === "interviewing" ? "Interviewing" : m.funnel.offer === 1 ? "Offer" : "Offers"}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <SectionCard id="needs" title="Hiring needs" description="Open requisitions, most at risk first. At risk means the target start is within 3 weeks with no offer out.">
        {needs.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {needs.map(({ req, health, daysOpen }) => {
              const h = HEALTH[health];
              return (
                <li key={req.id} className="grid content-start gap-3 rounded-lg border p-4">
                  <div className="grid gap-0.5">
                    <h3 className="font-semibold">{req.title}</h3>
                    <p className="text-sm text-muted-foreground">
                      {req.department} · {req.location}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Pill tone={h.tone} icon={h.icon}>{h.label}</Pill>
                    {req.priority === "normal" ? null : (
                      <Pill tone={req.priority === "critical" ? "stale" : "hold"} icon={Flame}>{PRIORITY[req.priority]}</Pill>
                    )}
                    <WorkerPill type={req.workerType} />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Open Positions</dt>
                      <dd className="tabular font-medium">
                        {openings(req)} of {req.headcount}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Days Open</dt>
                      <dd className="tabular font-medium">{daysOpen}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Target Start</dt>
                      <dd className="font-medium">{formatDay(req.targetStartDate)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Recruiter</dt>
                      <dd className="font-medium">{req.recruiter}</dd>
                    </div>
                  </dl>
                  <p className="text-sm text-muted-foreground">
                    <span className="sr-only">Pipeline: </span>
                    <span className="tabular">
                      {req.pipeline.applied} applied, {req.pipeline.screening} screening, {req.pipeline.interviewing} interviewing, {req.pipeline.offer} {req.pipeline.offer === 1 ? "offer" : "offers"}
                    </span>
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground">No open requisitions. New ones will appear here with their pipeline.</p>
        )}
      </SectionCard>

      <SectionCard id="trends" title="Trends" description="The last 12 months of hiring.">
        <TrendChart history={doc.history} />
      </SectionCard>

      <SectionCard
        id="compliance"
        title="Compliance calendar"
        description="Team-wide filing and policy dates. Illustrative US examples: confirm the rules and dates for your states with counsel."
      >
        <ul className="grid gap-2">
          {compliance.map((c) => (
            <li key={c.id} className={cn("grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center", c.doneAt && "bg-surface")}>
              <div className="grid min-w-0 gap-1">
                <span className="font-medium">{c.title}</span>
                <span className="text-sm text-muted-foreground">{c.detail}</span>
                <span className="text-sm text-muted-foreground">
                  {formatLongDay(c.dueDate)} · {c.cadence === "one-time" ? "One Time" : c.cadence === "monthly" ? "Monthly" : c.cadence === "quarterly" ? "Quarterly" : "Annual"} · {OWNER_LABELS[c.owner]}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <DuePill status={c.status === "later" ? "later" : c.status} dueDate={c.dueDate} today={today} />
                <Button
                  variant="outline"
                  size="lg"
                  aria-label={`${c.doneAt ? "Mark Not Done" : "Mark Done"}: ${c.title}`}
                  onClick={() => {
                    const r = toggleCompliance(c.id);
                    if (r) announce(r.done ? `${r.title} marked done` : `${r.title} marked not done`);
                  }}
                >
                  {c.doneAt ? "Mark Not Done" : "Mark Done"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
