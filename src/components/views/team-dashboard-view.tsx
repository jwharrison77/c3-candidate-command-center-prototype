"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, BriefcaseBusiness, ChartColumn, ClipboardCheck, Hourglass, LayoutGrid, TriangleAlert, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { HELP, MetricHelp } from "@/components/team/metric-help";
import { MentionsForYou } from "@/components/team/notes";
import { CompliancePill, DuePill, formatDay, formatLongDay, SectionCard } from "@/components/team/parts";
import {
  AcceptanceMeter,
  DataTable,
  HEALTH_PARTS,
  monthLabel,
  partsFrom,
  PipelineBars,
  pipelineRows,
  SegmentedBar,
  SparkTile,
  TASK_PARTS,
} from "@/components/team/metric-charts";
import { ReqCard } from "@/components/team/req-card";
import { TrendChart } from "@/components/team/trend-chart";
import { useC3 } from "@/lib/store/context";
import {
  attentionItems,
  hiringNeeds,
  PERIOD_LABELS,
  PERIODS,
  offerTotals,
  openingsByHealth,
  periodMetrics,
  taskBuckets,
  type TeamMetrics,
  STALLED_DAYS,
  stalledCandidates,
  teamMetrics,
  upcomingCompliance,
  type Period,
} from "@/lib/team/derive";
import { OWNER_LABELS } from "@/lib/team/onboarding";
import { STAGE_LABELS } from "@/lib/team/pipeline";
import { canSee, type Role } from "@/lib/team/roles";
import { PIPELINE_STAGES, type TeamDoc } from "@/lib/team/schema";
import { useTeam } from "@/lib/team/store";
import { cn } from "@/lib/utils";

/** The arrow shows the direction; the colour and words say whether that's good. */
function Metric({
  label,
  value,
  note,
  trend,
  direction,
  help,
}: {
  label: string;
  value: string;
  note: string;
  trend?: "good" | "bad" | "neutral";
  direction?: "up" | "down";
  /** How the number is worked out, for metrics that aren't self-explanatory. */
  help?: ReactNode;
}) {
  const Icon = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : trend === "bad" ? TriangleAlert : null;
  return (
    <div className="grid content-start gap-1 rounded-lg border bg-card p-4 shadow-xs md:p-5">
      <dt className="flex items-start justify-between gap-2 text-sm font-medium text-muted-foreground">
        <span>{label}</span>
        {help ? <MetricHelp metric={label}>{help}</MetricHelp> : null}
      </dt>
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
  const [view, setView] = useState<"cards" | "graphs">("cards");
  const [table, setTable] = useState(false);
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
  const seesPeople = canSee(viewer, "people");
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
          {seesPeople ? (
            <Button asChild variant="outline" size="lg">
              <Link href="/team/people/">
                <UsersRound aria-hidden="true" />
                Go to People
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

      <MentionsForYou />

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
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <div role="group" aria-label="Show metrics as" className="inline-flex rounded-lg bg-muted p-1">
              {(["cards", "graphs"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium",
                    view === v ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {v === "cards" ? <LayoutGrid aria-hidden="true" className="size-4" /> : <ChartColumn aria-hidden="true" className="size-4" />}
                  {v === "cards" ? "Cards" : "Graphs"}
                </button>
              ))}
            </div>
            {view === "graphs" ? (
              <Button variant="outline" size="lg" aria-pressed={table} onClick={() => setTable((t) => !t)}>
                {table ? "Show as Graphs" : "Show as Table"}
              </Button>
            ) : null}
          </div>
        </div>
        {view === "graphs" ? (
          <MetricGraphs
            doc={doc}
            today={today}
            role={viewer.role}
            period={period}
            table={table}
            hires={{ value: String(pm.hires), ...hiresChange }}
            fill={{ value: pm.avgDaysToFill === null ? "None" : String(pm.avgDaysToFill), ...fillChange }}
            funnel={m.funnel}
            yours={yours}
          />
        ) : (
          <>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {admin ? (
                <>
                  <Metric label={`Hires, ${PERIOD_LABELS[period]}`} value={String(pm.hires)} {...hiresChange} help={HELP.hires} />
                  <Metric
                    label={`Avg Days to Fill, ${PERIOD_LABELS[period]}`}
                    value={pm.avgDaysToFill === null ? "None" : String(pm.avgDaysToFill)}
                    {...fillChange}
                    help={HELP.fill}
                  />
                  <Metric label="Open Positions" value={String(m.openings)} note={`Across ${m.openReqs} open requisitions`} help={HELP.openPositions} />
                  <Metric
                    label="Offer Acceptance"
                    value={m.offerAcceptance === null ? "None" : `${m.offerAcceptance}%`}
                    note="Accepted out of offers answered"
                    help={HELP.offers}
                  />
                  <Metric label="Starting in 14 Days" value={String(m.startingSoon)} note="Employees and contractors" />
                  <Metric
                    label="Overdue Onboarding and Compliance"
                    value={String(m.overdueAll)}
                    note={m.overdueCompliance ? `${m.overdueCompliance} with a legal deadline` : "None with a legal deadline"}
                    trend={m.overdueCompliance ? "bad" : "neutral"}
                    help={HELP.overdue}
                  />
                </>
              ) : null}
              {yours ? (
                <>
                  <Metric
                    label="Open Positions"
                    value={String(m.openings)}
                    note={`Across your ${m.openReqs} open ${m.openReqs === 1 ? "requisition" : "requisitions"}`}
                    help={HELP.openPositions}
                  />
                  <Metric
                    label="In Pipeline"
                    value={String(inPipeline)}
                    note={`${m.funnel.offer} ${m.funnel.offer === 1 ? "offer" : "offers"} out`}
                    help={HELP.inPipeline}
                  />
                  <Metric
                    label="Stalled Candidates"
                    value={String(stalled.length)}
                    note={`No movement in ${STALLED_DAYS} days or more`}
                    trend={stalled.length ? "bad" : "neutral"}
                  />
                </>
              ) : null}
              {viewer.role === "recruiter" ? (
                <Metric
                  label="Offer Acceptance"
                  value={m.offerAcceptance === null ? "None" : `${m.offerAcceptance}%`}
                  note="Accepted out of offers answered"
                  help={HELP.offers}
                />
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
                    help={HELP.overdueTasks}
                  />
                </>
              ) : null}
            </dl>
            {seesReqs ? (
              <div className="grid gap-2 rounded-lg border bg-card p-4 md:p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{yours ? "Pipeline across your open requisitions" : "Pipeline across open requisitions"}</h3>
                  <MetricHelp metric="the pipeline">{HELP.pipeline}</MetricHelp>
                </div>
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
          </>
        )}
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

      <SectionCard
        id="data-handling"
        title="How this demo handles sensitive data"
        description="New hire records hold identity, tax and pay details, so the design keeps them out of places they don't belong."
      >
        <ul className="grid list-disc gap-2 pl-5">
          <li>
            <span className="font-medium">Fictional people only.</span> Every name and email is invented, on reserved example domains. Don&apos;t enter real
            people&apos;s details.
          </li>
          <li>
            <span className="font-medium">No sensitive fields.</span> There&apos;s nowhere to enter Social Security numbers, bank details, birth dates or
            identity documents. Those belong in the HR and payroll systems, which encrypt them and control who can see them.
          </li>
          <li>
            <span className="font-medium">Stays in this tab.</span> The data lives in this browser tab and is gone when you close it. Nothing is sent to a
            server.
          </li>
          <li>
            <span className="font-medium">Roles are a preview.</span> Switching roles changes what you see, but only in this browser. A real system decides
            the role at sign-in, enforces it on the server and keeps an audit log of who viewed or changed each record.
          </li>
          <li>
            <span className="font-medium">Email and links.</span> The welcome email asks for nothing sensitive and opens in your own email app, where you
            review it before sending. Profile links are saved only if they&apos;re web addresses, so a link can&apos;t run code.
          </li>
        </ul>
      </SectionCard>
    </div>
  );
}

const PERIOD_MONTH_COUNT: Record<Period, number> = { month: 1, quarter: 3, year: 12 };

type Change = { value: string; note: string; trend: "good" | "bad" | "neutral"; direction?: "up" | "down" };

/** The metrics as charts, following the role like the cards do. */
function MetricGraphs({
  doc,
  today,
  role,
  period,
  table,
  hires,
  fill,
  funnel,
  yours,
}: {
  doc: TeamDoc;
  today: string;
  role: Role;
  period: Period;
  table: boolean;
  hires: Change;
  fill: Change;
  funnel: TeamMetrics["funnel"];
  yours: boolean;
}) {
  const admin = role === "hr-admin";
  const showReqs = role !== "it";
  const showTasks = role !== "recruiter";
  const showOffers = admin || role === "recruiter";
  const health = partsFrom(openingsByHealth(doc, today), HEALTH_PARTS);
  const tasks = partsFrom(taskBuckets(doc, today), TASK_PARTS);
  const offers = offerTotals(doc);
  const pipelineTitle = yours ? "Pipeline across your open requisitions" : "Pipeline across open requisitions";
  const tasksTitle = role === "it" ? "IT tasks" : role === "hiring-manager" ? "Your new hires' onboarding tasks" : "Onboarding tasks";

  if (table) {
    return (
      <div className="grid gap-3 lg:grid-cols-2">
        {admin ? (
          <DataTable
            caption="Hires and average days to fill, by month"
            head={["Month", "Hires", "Avg Days to Fill"]}
            rows={doc.history.map((h) => [monthLabel(h.month), h.hires, h.avgDaysToFill])}
          />
        ) : null}
        {showReqs ? <DataTable caption="Open positions by health" head={["Health", "Open Positions"]} rows={health.map((p) => [p.label, p.value])} /> : null}
        {showReqs ? (
          <DataTable
            caption={pipelineTitle}
            head={["Stage", "Candidates", "Share of Previous"]}
            rows={pipelineRows(funnel).map((r) => [r.name, r.value, r.conversion === null ? "Start" : `${r.conversion}%`])}
          />
        ) : null}
        {showOffers ? (
          <DataTable
            caption="Offer acceptance"
            head={["Offers", "Count"]}
            rows={[
              ["Accepted", offers.accepted],
              ["Declined", offers.declined],
            ]}
          />
        ) : null}
        {showTasks ? <DataTable caption={tasksTitle} head={["Status", "Tasks"]} rows={tasks.map((p) => [p.label, p.value])} /> : null}
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {admin ? (
        <>
          <SparkTile
            title={`Hires, ${PERIOD_LABELS[period]}`}
            {...hires}
            history={doc.history}
            measure="hires"
            highlight={PERIOD_MONTH_COUNT[period]}
            unit="hires"
            help={HELP.hires}
          />
          <SparkTile
            title={`Avg days to fill, ${PERIOD_LABELS[period]}`}
            {...fill}
            history={doc.history}
            measure="avgDaysToFill"
            highlight={PERIOD_MONTH_COUNT[period]}
            unit="days"
            help={HELP.fill}
          />
        </>
      ) : null}
      {showOffers ? <AcceptanceMeter {...offers} help={HELP.offers} /> : null}
      {showReqs ? (
        <SegmentedBar
          title="Open positions by health"
          parts={health}
          unit={["open position", "open positions"]}
          empty="No open positions right now."
          help={HELP.health}
        />
      ) : null}
      {showReqs ? <PipelineBars funnel={funnel} title={pipelineTitle} help={HELP.pipeline} /> : null}
      {showTasks ? (
        <SegmentedBar
          title={tasksTitle}
          subtitle="Across every checklist in this view"
          parts={tasks}
          unit={["task", "tasks"]}
          empty="No onboarding tasks in this view."
          help={HELP.tasks}
        />
      ) : null}
    </div>
  );
}
