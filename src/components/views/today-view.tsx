"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { differenceInCalendarDays } from "date-fns";
import {
  Activity,
  CircleCheck,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  CircleAlert,
  CloudDownload,
  Hand,
  Hourglass,
  Lightbulb,
  MessageSquarePlus,
  Plus,
  Sparkles,
  TriangleAlert,
  ClipboardCheck,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormatChip, FreshnessBadge, OverdueBadge, Pill } from "@/components/c3/badges";
import { cn } from "@/lib/utils";
import {
  EVENT_TYPE_LABELS,
  computeMetrics,
  computeSignals,
  computeToday,
  type Signal,
  type SignalTone,
  daysQuiet,
  formatDate,
  formatDateTimeWithZone,
  formatDayHeading,
  formatTimeWithZone,
  groupByDay,
  isOverdue,
  lastActivity,
  parseDue,
  relativeTime,
} from "@/lib/derive";
import { useActions, useC3, useDoc, useNow } from "@/lib/store/context";
import { AuditCard } from "@/components/c3/audit-card";
import { OWNER_LABELS, TaskDue } from "@/components/c3/onboarding/checklist";
import { onboardingDueSoon } from "@/lib/onboarding/checklist";
import { toDateString } from "@/lib/team/onboarding";
import { ReportView } from "@/components/c3/ask/report-view";
import { useAi } from "@/lib/ai/context";
import { computeReport } from "@/lib/ai/tools/report";
import type { C3Document } from "@/lib/schema";

function TodaySection({
  id,
  title,
  icon: Icon,
  count,
  children,
}: {
  id: string;
  title: string;
  icon: typeof Hand;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-h`}
      className="grid content-start gap-4 rounded-lg border bg-card p-6 shadow-xs scroll-mt-24"
    >
      <h2 id={`${id}-h`} className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
        <span aria-hidden="true" className="inline-flex size-8 items-center justify-center rounded-lg bg-notice-bg text-insight">
          <Icon className="size-4" />
        </span>
        {title}
        {count !== undefined ? (
          <span className="tabular rounded-full bg-surface px-2 text-sm font-medium text-muted-foreground">
            {count}
            <span className="sr-only"> {count === 1 ? "item" : "items"}</span>
          </span>
        ) : null}
      </h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="grid gap-2 rounded-lg border border-dashed p-5 text-muted-foreground">{children}</div>;
}

function OppLink({ id, company, role }: { id: string; company: string; role: string }) {
  return (
    <Link href={`/opportunity/?id=${id}`} className="group grid w-fit gap-0.5">
      <span className="font-semibold underline-offset-2 group-hover:underline">{company}</span>
      <span className="text-sm text-muted-foreground">{role}</span>
    </Link>
  );
}

function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

type Trend = "up" | "good" | "warn" | "neutral";

function MetricTile({
  label,
  value,
  note,
  trend = "neutral",
}: {
  label: string;
  value: string;
  note: string;
  trend?: Trend;
}) {
  const TrendIcon: LucideIcon | null =
    trend === "up" ? ArrowUpRight : trend === "good" ? CircleCheck : trend === "warn" ? CircleAlert : null;
  return (
    <div className="grid content-start gap-1 rounded-lg border bg-card p-5 shadow-xs">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="tabular text-4xl font-semibold tracking-tight">{value}</dd>
      <dd
        className={cn(
          "flex items-center gap-1 text-sm font-medium",
          trend === "up" || trend === "good" ? "text-up" : trend === "warn" ? "text-warn" : "text-muted-foreground",
        )}
      >
        {TrendIcon ? <TrendIcon aria-hidden="true" className="size-4 shrink-0" /> : null}
        <span className="tabular">{note}</span>
      </dd>
    </div>
  );
}

const SIGNAL_TAGS: Record<SignalTone, { label: string; tone: "stale" | "me" | "win"; icon: LucideIcon }> = {
  risk: { label: "Risk", tone: "stale", icon: TriangleAlert },
  attention: { label: "Attention", tone: "me", icon: CircleAlert },
  opportunity: { label: "Opportunity", tone: "win", icon: Lightbulb },
};

function SignalsPanel({ signals }: { signals: Signal[] }) {
  return (
    <section aria-labelledby="signals-h" className="grid gap-5 rounded-lg bg-signals-bg p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-insight">
          <Sparkles aria-hidden="true" className="size-5" />
          <span>
            C<sup>3</sup> Signals
          </span>
        </p>
        <span className="tabular rounded-full bg-card px-2.5 py-0.5 text-sm font-medium text-insight">
          {signals.length} {signals.length === 1 ? "signal" : "signals"}
        </span>
      </div>
      <h2 id="signals-h" className="text-2xl font-semibold tracking-tight md:text-3xl">
        {signals.length ? "Here\u2019s what deserves your attention." : "All clear for now."}
      </h2>
      {signals.length ? (
        <ul className="grid gap-3">
          {signals.map((sig) => {
            const tag = SIGNAL_TAGS[sig.tone];
            const internal = sig.href.startsWith("#");
            const linkClass =
              "inline-flex min-h-11 items-center gap-1.5 font-semibold text-insight underline-offset-2 hover:underline";
            return (
              <li key={sig.id} className="grid gap-2 rounded-lg bg-card p-5 shadow-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={tag.tone} icon={tag.icon}>
                    {tag.label}
                  </Pill>
                  <h3 className="font-semibold">{sig.title}</h3>
                </div>
                <p>{sig.detail}</p>
                <p>
                  {internal ? (
                    <a href={sig.href} className={linkClass}>
                      {sig.linkLabel}
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </a>
                  ) : (
                    <Link href={sig.href} className={linkClass}>
                      {sig.linkLabel}
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm">Nothing overdue, nothing gone quiet. Keep adding leads to stay ahead.</p>
      )}
      <p className="text-sm text-muted-foreground">
        Worked out from your own pipeline by simple rules. No AI, and nothing leaves this browser.
      </p>
    </section>
  );
}

/** Reports pinned from Ask C3, recomputed from current data each time. Hidden when none are pinned. */
/** Open onboarding tasks overdue or due within 2 days, so nothing slips before a start date. */
function OnboardingDue({ doc, now }: { doc: C3Document; now: Date }) {
  const { guard } = useActions();
  const due = onboardingDueSoon(doc, now);
  if (!due.length) return null;
  const today = toDateString(now);
  return (
    <TodaySection id="onboarding-due" title="Onboarding due soon" icon={ClipboardCheck} count={due.length}>
      <p className="text-sm text-muted-foreground">Open tasks that are overdue or due in the next 2 days.</p>
      <ul className="grid gap-2">
        {due.map(({ task, opportunity }) => (
          <li key={task.id} className="flex items-start gap-3 rounded-lg border p-3">
            <input
              id={`today-task-${task.id}`}
              type="checkbox"
              checked={false}
              onChange={() => guard((r) => r.updateOnboardingTask(task.id, { status: "Done" }), () => `${task.title} done`)}
              className="mt-0.5 size-6 shrink-0 accent-[var(--up)]"
              aria-label={`Mark done: ${task.title}, ${opportunity.company}`}
            />
            <div className="grid min-w-0 flex-1 gap-1">
              <Link href={`/opportunity/?id=${opportunity.id}&tab=onboarding`} className="w-fit font-medium underline-offset-2 hover:underline">
                {task.title}
              </Link>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span>{opportunity.company}</span>
                <span>{OWNER_LABELS[task.owner]}</span>
                <TaskDue task={task} today={today} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </TodaySection>
  );
}

function PinnedReports({ doc, now }: { doc: C3Document; now: Date }) {
  const { pinned, unpin } = useAi();
  const { announce } = useC3();
  if (!pinned.length) return null;
  return (
    <section aria-labelledby="pinned-h" className="grid gap-4">
      <h2 id="pinned-h" className="text-lg font-semibold tracking-tight">
        Pinned reports
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {pinned.map((p) => (
          <ReportView
            key={p.id}
            report={computeReport(doc, p.spec, now)}
            onUnpin={() => {
              unpin(p.id);
              announce("Report unpinned");
            }}
          />
        ))}
      </div>
    </section>
  );
}

export function TodayView() {
  const doc = useDoc();
  const now = useNow();
  const { openCommand, isDemo, lastExportAt, enterDemo } = useC3();
  if (!doc) return null;

  const t = computeToday(doc, now);
  const m = computeMetrics(doc, now, t);
  const signals = computeSignals(doc, now, 3, t);
  const hasData = doc.opportunities.length > 0;
  const opp = (id: string) => doc.opportunities.find((o) => o.id === id);
  const stale = doc.workspace.settings.staleAfterDays;
  const needsBackup =
    !isDemo &&
    doc.opportunities.length > 0 &&
    (!lastExportAt || differenceInCalendarDays(now, new Date(lastExportAt)) >= 7);

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg bg-rail p-6 text-rail-fg shadow-sm md:p-8 [&_:focus-visible]:outline-rail-accent">
        <div className="grid gap-1">
          <p className="text-sm font-medium text-rail-accent">{greeting(now)}</p>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Today</h1>
          <p className="text-sm text-rail-muted">
            {new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(now)}
            {hasData ? (
              <>
                {" · "}
                {m.yourMove === 0
                  ? "Nothing is waiting on you"
                  : `${m.yourMove} ${m.yourMove === 1 ? "thing is" : "things are"} waiting on you`}
              </>
            ) : null}
          </p>
        </div>
        <Button size="lg" onClick={() => openCommand("new-opportunity")}>
          <Plus aria-hidden="true" />
          New Opportunity
        </Button>
      </div>

      {hasData ? (
        <section aria-labelledby="metrics-h">
          <h2 id="metrics-h" className="sr-only">
            Pipeline at a glance
          </h2>
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricTile
              label="Active Opportunities"
              value={String(m.active)}
              note={m.addedThisWeek ? `${m.addedThisWeek} added this week` : "None added this week"}
              trend={m.addedThisWeek ? "up" : "neutral"}
            />
            <MetricTile
              label="Interviews This Week"
              value={String(m.interviewsThisWeek)}
              note={
                m.nextInterview
                  ? `Next: ${m.nextInterview.opportunity?.company ?? "interview"}, ${relativeTime(new Date(m.nextInterview.interview.start))}`
                  : "None scheduled"
              }
            />
            <MetricTile
              label="Response Rate"
              value={m.responseRate === null ? "\u2013" : `${m.responseRate}%`}
              note={
                m.applied
                  ? `${m.responded} of ${m.applied} applications reached a screen`
                  : "No applications sent yet"
              }
              trend={m.responseRate !== null && m.responseRate >= 30 ? "up" : "neutral"}
            />
            <MetricTile
              label="Waiting on You"
              value={String(m.yourMove)}
              note={m.overdue ? `${m.overdue} overdue` : "Nothing overdue"}
              trend={m.overdue ? "warn" : "good"}
            />
          </dl>
        </section>
      ) : null}

      {hasData ? <OnboardingDue doc={doc} now={now} /> : null}

      {hasData ? <SignalsPanel signals={signals} /> : null}

      {hasData ? <AuditCard now={now} /> : null}

      {hasData ? <PinnedReports doc={doc} now={now} /> : null}

      {needsBackup ? (
        <aside aria-label="Backup reminder" className="flex flex-wrap items-center gap-3 rounded-lg bg-notice-bg px-4 py-3 text-sm text-notice-fg">
          <CloudDownload aria-hidden="true" className="size-5 shrink-0" />
          <p className="flex-1">
            {lastExportAt
              ? `Your last backup was ${formatDate(new Date(lastExportAt))}.`
              : "You haven't exported a backup yet."}{" "}
            Your data lives only in this browser, so a quick export keeps it safe.
          </p>
          <Link href="/settings/#backup" className="font-medium underline underline-offset-2">
            Export a Backup
          </Link>
        </aside>
      ) : null}

      {doc.opportunities.length === 0 ? (
        <section aria-labelledby="welcome-h" className="grid gap-3 rounded-lg border bg-card p-6 shadow-xs">
          <h2 id="welcome-h" className="text-lg font-semibold">
            Welcome to <span aria-hidden="true">C³</span><span className="sr-only">C3</span>
          </h2>
          <p className="text-sm">
            Track every application, interview and follow-up in one place. Your data stays in this browser. Add your first
            opportunity to get started, or look around with fictional demo data.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" onClick={() => openCommand("new-opportunity")}>
              <Plus aria-hidden="true" />
              Add Your First Opportunity
            </Button>
            <Button size="lg" variant="outline" onClick={enterDemo}>
              Try Demo Data
            </Button>
          </div>
        </section>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-2">
        <TodaySection id="interviews-week" title="Interviews today and this week" icon={CalendarCheck} count={t.interviewsThisWeek.length}>
          {t.interviewsThisWeek.length ? (
            <div className="grid gap-4">
              {groupByDay(t.interviewsThisWeek, (i) => new Date(i.start)).map((g) => (
                <div key={g.day.toISOString()} className="grid gap-2">
                  <h3 className="font-semibold">{formatDayHeading(g.day, now)}</h3>
                  <ul className="grid gap-3">
                    {g.items.map((iv) => {
                      const o = opp(iv.opportunityId);
                      const start = new Date(iv.start);
                      const round = o?.interviewRounds.find((r) => r.id === iv.roundId);
                      return (
                        <li key={iv.id} className="grid gap-2 rounded-lg border p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <time dateTime={iv.start} className="font-medium">
                              {relativeTime(start)}, {formatTimeWithZone(start)}
                            </time>
                            <FormatChip format={iv.format} />
                          </div>
                          {o ? <OppLink id={o.id} company={o.company} role={o.roleTitle} /> : null}
                          {round ? <p className="text-muted-foreground">Round: {round.name}</p> : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <Empty>
              <p>Nothing on deck. Good day to follow up on quiet leads.</p>
              <p>
                <a href="#going-quiet" className="font-medium text-foreground underline underline-offset-2">
                  See who&apos;s going quiet
                </a>
              </p>
            </Empty>
          )}
        </TodaySection>

        <TodaySection id="your-move" title="Your move" icon={Hand} count={t.yourMove.length}>
          {t.yourMove.length ? (
            <ul className="grid gap-3">
              {t.yourMove.map((o) => (
                <li key={o.id} className="grid gap-2 rounded-lg border p-4">
                  <OppLink id={o.id} company={o.company} role={o.roleTitle} />
                  <p>{o.nextAction ?? "Decide on a next step."}</p>
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    {o.nextActionDue ? <span>Due {formatDate(parseDue(o.nextActionDue))}</span> : <span>No due date</span>}
                    {isOverdue(o, now) ? <OverdueBadge /> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              <p>Nothing is waiting on you. Nice.</p>
              <p>
                <button type="button" onClick={() => openCommand("log-event")} className="font-medium text-foreground underline underline-offset-2">
                  Log an update
                </button>{" "}
                when you hear back, or add a new lead.
              </p>
            </Empty>
          )}
        </TodaySection>

        <TodaySection id="going-quiet" title="Going quiet" icon={Hourglass} count={t.goingQuiet.length}>
          <p className="text-sm text-muted-foreground">
            Waiting on them with no activity for {stale} {stale === 1 ? "day" : "days"} or more.
          </p>
          {t.goingQuiet.length ? (
            <ul className="grid gap-3">
              {t.goingQuiet.map((o) => (
                <li key={o.id} className="grid gap-3 rounded-lg border p-4">
                  <OppLink id={o.id} company={o.company} role={o.roleTitle} />
                  <div className="flex flex-wrap items-center gap-2">
                    <FreshnessBadge days={daysQuiet(doc, o, now)} />
                    <span className="text-muted-foreground">Last activity {formatDate(lastActivity(doc, o))}</span>
                  </div>
                  <div>
                    <Button variant="outline" size="sm" onClick={() => openCommand("log-event", o.id)}>
                      <MessageSquarePlus aria-hidden="true" />
                      Log Follow-Up<span className="sr-only"> for {o.company}</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              <p>Nobody has gone quiet. Everything you&apos;re waiting on has moved in the last {stale} days.</p>
            </Empty>
          )}
        </TodaySection>

        <TodaySection id="recent-activity" title="Recent activity" icon={Activity} count={t.recentActivity.length}>
          <p className="text-sm text-muted-foreground">The last 7 days.</p>
          {t.recentActivity.length ? (
            <ul className="grid gap-3">
              {t.recentActivity.slice(0, 15).map((ev) => {
                const o = opp(ev.opportunityId);
                const d = new Date(ev.date);
                return (
                  <li key={ev.id} className="grid gap-2 rounded-lg border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone="chip" icon={Activity}>
                        {EVENT_TYPE_LABELS[ev.type]}
                      </Pill>
                      <time dateTime={ev.date} className="text-muted-foreground">
                        {formatDateTimeWithZone(d)} ({relativeTime(d)})
                      </time>
                    </div>
                    {o ? <OppLink id={o.id} company={o.company} role={o.roleTitle} /> : null}
                    {ev.summary ? <p>{ev.summary}</p> : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>
              <p>No activity logged this week. Press N to log an application, email or call.</p>
            </Empty>
          )}
        </TodaySection>
      </div>
    </div>
  );
}
