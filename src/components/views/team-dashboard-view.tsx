"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, BriefcaseBusiness, ClipboardCheck, Hourglass, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { CompliancePill, DuePill, formatDay, formatLongDay, SectionCard } from "@/components/team/parts";
import { ReqCard } from "@/components/team/req-card";
import { TrendChart } from "@/components/team/trend-chart";
import { useC3 } from "@/lib/store/context";
import {
  attentionItems,
  hiringNeeds,
  PERIOD_LABELS,
  PERIODS,
  periodMetrics,
  STALLED_DAYS,
  stalledCandidates,
  teamMetrics,
  upcomingCompliance,
  type Period,
} from "@/lib/team/derive";
import { OWNER_LABELS } from "@/lib/team/onboarding";
import { STAGE_LABELS } from "@/lib/team/pipeline";
import { canSee, type Role } from "@/lib/team/roles";
import { PIPELINE_STAGES } from "@/lib/team/schema";
import { useTeam } from "@/lib/team/store";
import { cn } from "@/lib/utils";

/** The arrow shows the direction; the colour and words say whether that's good. */
function Metric({
  label,
  value,
  note,
  trend,
  direction,
}: {
  label: string;
  value: string;
  note: string;
  trend?: "good" | "bad" | "neutral";
  direction?: "up" | "down";
}) {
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

const DASHBOARD_INTROS: Record<Role, string> = {
  "hr-admin": "what needs attention today, this week and this quarter.",
  recruiter: "your requisitions, where each pipeline stands, and who's waiting on you.",
  "hiring-manager": "your open roles and your new hires' first 90 days.",
  it: "equipment and accounts to get ready for new hires.",
};

const ATTENTION_DESCRIPTIONS: Record<Role, string> = {
  "hr-admin": "Overdue and due in the next 7 days, across onboarding and team compliance. Compliance items carry legal deadlines.",
  recruiter: "",
  "hiring-manager": "Overdue and due in the next 7 days on your new hires' checklists. You can check off the tasks you own.",
  it: "Equipment and access tasks overdue or due in the next 7 days, across every new hire.",
};

export function TeamDashboardView() {
  const { doc, today, toggleCompliance, viewer } = useTeam();
  const { announce } = useC3();
  const [period, setPeriod] = useState<Period>("quarter");
  const [showAll, setShowAll] = useState(false);
  if (!doc)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading the Hiring Team demo…
      </p>
    );

  const attention = attentionItems(doc, today);
  const shown = showAll ? attention : attention.slice(0, 6);
  const m = teamMetrics(doc, today);
  const pm = periodMetrics(doc.history, period);
  const hiresChange = change(pm.hires, pm.previousHires, pm.hires === 1 ? "hire" : "hires");
  const fillChange = change(pm.avgDaysToFill, pm.previousAvgDaysToFill, "days", true);
  const needs = hiringNeeds(doc, today);
  const compliance = upcomingCompliance(doc, today);
  const stalled = stalledCandidates(doc, today);
  const admin = viewer.role === "hr-admin";
  const seesReqs = canSee(viewer, "requisitions");
  const seesOnboarding = canSee(viewer, "onboarding");
  const yours = viewer.role === "recruiter" || viewer.role === "hiring-manager";
  const inPipeline = PIPELINE_STAGES.reduce((n, k) => n + m.funnel[k], 0);

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">Hiring dashboard</h1>
          <p className="text-muted-foreground">
            {doc.company}: {DASHBOARD_INTROS[viewer.role]}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {seesReqs ? (
            <Button asChild variant="outline" size="lg">
              <Link href="/team/requisitions/">
                <BriefcaseBusiness aria-hidden="true" />
                Go to Requisitions
              </Link>
            </Button>
          ) : null}
          {seesOnboarding ? (
            <Button asChild variant="outline" size="lg">
              <Link href="/team/onboarding/">
                <ClipboardCheck aria-hidden="true" />
                Go to Onboarding
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      {seesOnboarding ? (
        <SectionCard id="attention" title="Needs attention" description={ATTENTION_DESCRIPTIONS[viewer.role]}>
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
                        {a.context} · {OWNER_LABELS[a.owner]} · {formatDay(a.dueDate)}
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
      ) : null}

      {yours ? (
        <SectionCard
          id="stalled"
          title="Stalled candidates"
          description={`Candidates on your open requisitions with no movement for ${STALLED_DAYS} days or more, longest wait first.`}
        >
          {stalled.length ? (
            <ul className="grid gap-2">
              {stalled.map(({ candidate: c, req, days }) => (
                <li key={c.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="grid min-w-0 gap-0.5">
                    <Link
                      href={`/team/requisition/?id=${req.id}`}
                      className="inline-flex min-h-11 w-fit items-center font-medium underline-offset-4 hover:underline"
                    >
                      {c.name}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {req.title} · {STAGE_LABELS[c.stage]}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <Pill tone="stale" icon={Hourglass}>{`Stalled ${days} ${days === 1 ? "Day" : "Days"}`}</Pill>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid gap-1">
              <p className="font-medium">No stalled candidates</p>
              <p className="text-muted-foreground">Everyone on your requisitions has moved in the last {STALLED_DAYS} days.</p>
            </div>
          )}
        </SectionCard>
      ) : null}

      <section aria-labelledby="metrics-h" className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="metrics-h" className="text-xl font-semibold tracking-tight">
            Metrics
          </h2>
          {admin ? (
            <div role="group" aria-label="Period for hires and time to fill" className="inline-flex flex-wrap rounded-lg bg-muted p-1">
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={period === p}
                  onClick={() => setPeriod(p)}
                  className={cn(
                    "min-h-11 rounded-md px-3 text-sm font-medium",
                    period === p ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {PERIOD_LABELS[p]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {admin ? (
            <>
              <Metric label={`Hires, ${PERIOD_LABELS[period]}`} value={String(pm.hires)} {...hiresChange} />
              <Metric
                label={`Avg Days to Fill, ${PERIOD_LABELS[period]}`}
                value={pm.avgDaysToFill === null ? "None" : String(pm.avgDaysToFill)}
                {...fillChange}
              />
              <Metric label="Open Positions" value={String(m.openings)} note={`Across ${m.openReqs} open requisitions`} />
              <Metric label="Offer Acceptance" value={m.offerAcceptance === null ? "None" : `${m.offerAcceptance}%`} note="Accepted out of offers answered" />
              <Metric label="Starting in 14 Days" value={String(m.startingSoon)} note="Employees and contractors" />
              <Metric
                label="Overdue Onboarding and Compliance"
                value={String(m.overdueAll)}
                note={m.overdueCompliance ? `${m.overdueCompliance} with a legal deadline` : "None with a legal deadline"}
                trend={m.overdueCompliance ? "bad" : "neutral"}
              />
            </>
          ) : null}
          {yours ? (
            <>
              <Metric
                label="Open Positions"
                value={String(m.openings)}
                note={`Across your ${m.openReqs} open ${m.openReqs === 1 ? "requisition" : "requisitions"}`}
              />
              <Metric label="In Pipeline" value={String(inPipeline)} note={`${m.funnel.offer} ${m.funnel.offer === 1 ? "offer" : "offers"} out`} />
              <Metric
                label="Stalled Candidates"
                value={String(stalled.length)}
                note={`No movement in ${STALLED_DAYS} days or more`}
                trend={stalled.length ? "bad" : "neutral"}
              />
            </>
          ) : null}
          {viewer.role === "recruiter" ? (
            <Metric label="Offer Acceptance" value={m.offerAcceptance === null ? "None" : `${m.offerAcceptance}%`} note="Accepted out of offers answered" />
          ) : null}
          {viewer.role === "hiring-manager" || viewer.role === "it" ? (
            <>
              <Metric
                label="Starting in 14 Days"
                value={String(m.startingSoon)}
                note={viewer.role === "it" ? "Equipment and accounts to get ready" : "Your new hires"}
              />
              <Metric
                label={viewer.role === "it" ? "Overdue IT Tasks" : "Overdue Onboarding Tasks"}
                value={String(m.overdueTasks)}
                note={viewer.role === "it" ? "Across every new hire" : "On your new hires' checklists"}
                trend={m.overdueTasks ? "bad" : "neutral"}
              />
            </>
          ) : null}
        </dl>
        {seesReqs ? (
          <div className="grid gap-2 rounded-lg border bg-card p-4 md:p-5">
            <h3 className="font-semibold">{yours ? "Pipeline across your open requisitions" : "Pipeline across open requisitions"}</h3>
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
              {(["applied", "screening", "interviewing", "offer"] as const).map((k, i) => (
                <li key={k} className="flex items-center gap-2">
                  {i > 0 ? <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" /> : null}
                  <span className="rounded-lg bg-surface px-3 py-2">
                    <span className="tabular font-semibold">{m.funnel[k]}</span>{" "}
                    <span className="text-sm text-muted-foreground">
                      {k === "applied"
                        ? "Applied"
                        : k === "screening"
                          ? "Screening"
                          : k === "interviewing"
                            ? "Interviewing"
                            : m.funnel.offer === 1
                              ? "Offer"
                              : "Offers"}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </section>

      {seesReqs ? (
        <SectionCard
          id="needs"
          title={yours ? "Your requisitions" : "Hiring needs"}
          description="Open requisitions, most at risk first. At risk means the target start is within 3 weeks with no offer out."
        >
          {needs.length ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {needs.map((summary) => (
                <ReqCard key={summary.req.id} summary={summary} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">No open requisitions. New ones will appear here with their pipeline.</p>
          )}
        </SectionCard>
      ) : null}

      {canSee(viewer, "trends") ? (
        <SectionCard id="trends" title="Trends" description="The last 12 months of hiring.">
          <TrendChart history={doc.history} />
        </SectionCard>
      ) : null}

      {canSee(viewer, "compliance") ? (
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
                    {formatLongDay(c.dueDate)} ·{" "}
                    {c.cadence === "one-time" ? "One Time" : c.cadence === "monthly" ? "Monthly" : c.cadence === "quarterly" ? "Quarterly" : "Annual"} ·{" "}
                    {OWNER_LABELS[c.owner]}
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
      ) : null}
    </div>
  );
}
