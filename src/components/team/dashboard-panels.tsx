"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Hourglass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { NoteBody, NoteMeta } from "@/components/team/notes";
import { CompliancePill, DuePill, formatDay, formatLongDay, WorkerPill } from "@/components/team/parts";
import { HEALTH, HealthPill, PriorityPill } from "@/components/team/req-card";
import {
  openings,
  type AttentionItem,
  type DueStatus,
  type ReqHealth,
  type ReqSummary,
  type stalledCandidates,
  type upcomingCompliance,
} from "@/lib/team/derive";
import { whatYouNeed } from "@/lib/team/guidance";
import { mentionsOf, subjectInfo } from "@/lib/team/notes";
import { fromDateString, OWNER_LABELS } from "@/lib/team/onboarding";
import { actorName } from "@/lib/team/people";
import { STAGE_LABELS } from "@/lib/team/pipeline";
import type { Viewer } from "@/lib/team/roles";
import type { Cadence, TeamDoc } from "@/lib/team/schema";
import { cn } from "@/lib/utils";

/**
 * Pieces of the Hiring Team dashboard, which shows one section at a time in
 * tabs, with an Overview that previews them all.
 */

// ---------------------------------------------------------------------------
// The chosen tab, kept in the address (#compliance), so links and Back work
// ---------------------------------------------------------------------------

export const DASH_TABS = ["overview", "attention", "stalled", "needs", "compliance", "mentions", "metrics", "data"] as const;
export type DashTab = (typeof DASH_TABS)[number];

const TAB_EVENT = "c3:dashboard-tab";
const subscribeTab = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  window.addEventListener(TAB_EVENT, cb);
  return () => {
    window.removeEventListener("hashchange", cb);
    window.removeEventListener(TAB_EVENT, cb);
  };
};

/** The tab named in the address if this role has it, otherwise the first one. */
export function useDashTab(available: DashTab[]): [DashTab, (t: DashTab) => void] {
  const hash = useSyncExternalStore(
    subscribeTab,
    () => window.location.hash.slice(1),
    () => "",
  );
  const tab = (available as string[]).includes(hash) ? (hash as DashTab) : available[0];
  const setTab = (t: DashTab) => {
    // Replace rather than push, so switching tabs doesn't fill the Back history.
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${t}`);
    window.dispatchEvent(new Event(TAB_EVENT));
  };
  return [tab, setTab];
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

/** A small number with a label, for the top of the Overview. Warnings pair colour with words. */
export function Kpi({ label, value, note, warn }: { label: string; value: string; note: string; warn?: boolean }) {
  return (
    <div className="grid content-start gap-0.5 rounded-lg border bg-card p-3 sm:p-4">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="tabular text-3xl font-semibold tracking-tight">{value}</dd>
      <dd className={cn("text-sm", warn ? "font-medium text-warn" : "text-muted-foreground")}>{note}</dd>
    </div>
  );
}

/** One section's preview on the Overview, with a way to open its tab. */
export function OverviewCard({
  id,
  title,
  summary,
  more,
  onMore,
  children,
}: {
  id: string;
  title: string;
  summary?: ReactNode;
  /** The button that opens the full tab, like "View All 9". */
  more: string;
  onMore: () => void;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-lg border bg-card p-4 md:p-5">
      <div className="grid gap-1">
        <h2 id={`${id}-h`} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {summary ? <div className="text-sm text-muted-foreground">{summary}</div> : null}
      </div>
      {children}
      <Button variant="outline" size="lg" className="w-fit" onClick={onMore}>
        {more}
        <ArrowRight aria-hidden="true" />
      </Button>
    </section>
  );
}

/** A line in a short list: the name, quiet details under it, and status on the right. */
function Row({ title, meta, status, stack, note }: { title: ReactNode; meta: ReactNode; status?: ReactNode; stack?: boolean; note?: ReactNode }) {
  return (
    <li className={cn("grid gap-2 rounded-lg border p-3", !stack && "sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center")}>
      <div className="grid min-w-0 gap-0.5">
        {title}
        <span className="text-sm text-muted-foreground">{meta}</span>
      </div>
      {status ? <div className={cn("flex flex-wrap gap-2", !stack && "sm:justify-end")}>{status}</div> : null}
      {note ? <div className={cn(!stack && "sm:col-span-2")}>{note}</div> : null}
    </li>
  );
}

const linkClass = "inline-flex min-h-11 w-fit items-center text-left font-medium underline-offset-4 hover:underline";

// ---------------------------------------------------------------------------
// Needs attention and stalled candidates
// ---------------------------------------------------------------------------

/** Onboarding tasks link to the checklist; team compliance dates open the Compliance tab. */
export function AttentionList({ items, today, onCompliance, stack }: { items: AttentionItem[]; today: string; onCompliance?: () => void; stack?: boolean }) {
  return (
    <ul className="grid gap-2">
      {items.map((a) => (
        <Row
          key={`${a.source}-${a.id}`}
          stack={stack}
          title={
            a.source === "team" && onCompliance ? (
              <button type="button" className={linkClass} onClick={onCompliance}>
                {a.title}
              </button>
            ) : (
              <Link href={a.href} className={linkClass}>
                {/* The same task can be due for several hires, so the link names who it's for. One span, so flex adds no space before the comma. */}
                <span>
                  {a.title}
                  <span className="sr-only">, {a.context}</span>
                </span>
              </Link>
            )
          }
          meta={
            <>
              {a.context} · {OWNER_LABELS[a.owner]} · {formatDay(a.dueDate)}
            </>
          }
          status={
            <>
              <DuePill status={a.status} dueDate={a.dueDate} today={today} />
              {a.compliance ? <CompliancePill /> : null}
            </>
          }
          note={<NeedNote item={a} />}
        />
      ))}
    </ul>
  );
}

/** Guided prep for an onboarding task that's overdue or due within 2 days. */
function NeedNote({ item }: { item: AttentionItem }) {
  const need = whatYouNeed(item);
  if (!need) return null;
  return (
    <details className="rounded-lg bg-muted/60 px-3 text-sm" data-what-you-need>
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">
        What You&apos;ll Need<span className="sr-only">: {item.title}</span>
      </summary>
      <p className="pb-3">{need}</p>
    </details>
  );
}

export function StalledList({ stalled, stack }: { stalled: ReturnType<typeof stalledCandidates>; stack?: boolean }) {
  return (
    <ul className="grid gap-2">
      {stalled.map(({ candidate: c, req, days }) => (
        <Row
          key={c.id}
          stack={stack}
          title={
            <Link href={`/team/requisition/?id=${req.id}`} className={linkClass}>
              {c.name}
            </Link>
          }
          meta={
            <>
              {req.title} · {STAGE_LABELS[c.stage]}
            </>
          }
          status={<Pill tone="stale" icon={Hourglass}>{`Stalled ${days} ${days === 1 ? "Day" : "Days"}`}</Pill>}
        />
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Hiring needs
// ---------------------------------------------------------------------------

const NEED_HEALTH: Exclude<ReqHealth, "filled">[] = ["overdue", "at-risk", "on-track", "on-hold"];

export const healthCounts = (needs: ReqSummary[]) => NEED_HEALTH.map((h) => ({ health: h, count: needs.filter((n) => n.health === h).length }));

/** How many requisitions are in each health, as a quiet summary line with icons. */
export function HealthSummary({ needs }: { needs: ReqSummary[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Requisitions by health">
      {healthCounts(needs)
        .filter((h) => h.count)
        .map(({ health, count }) => {
          const h = HEALTH[health];
          return (
            <li key={health}>
              <Pill tone={h.tone} icon={h.icon}>
                <span className="tabular">{count}</span> {h.label}
              </Pill>
            </li>
          );
        })}
    </ul>
  );
}

/** Requisitions most at risk first, with the few that need a decision. */
export function NeedsPreview({ needs }: { needs: ReqSummary[] }) {
  return (
    <ul className="grid gap-2">
      {needs.map(({ req, health, counts }) => (
        <Row
          key={req.id}
          stack
          title={
            <Link href={`/team/requisition/?id=${req.id}`} className={linkClass}>
              {req.title}
            </Link>
          }
          meta={
            <>
              {openings(req)} of {req.headcount} open · Target start {formatDay(req.targetStartDate)} · {counts.offer} {counts.offer === 1 ? "offer" : "offers"}{" "}
              out
            </>
          }
          status={<HealthPill health={health} />}
        />
      ))}
    </ul>
  );
}

const cell = "px-3 py-2 align-middle";
const pinned = "sticky left-0 z-[1] border-r bg-card";

/** Every open requisition in one table, filtered by health, so the risky ones are easy to pick out. */
export function NeedsTable({ needs, showRecruiter, title }: { needs: ReqSummary[]; showRecruiter: boolean; title: string }) {
  const [health, setHealth] = useState<ReqHealth | "all">("all");
  const rows = health === "all" ? needs : needs.filter((n) => n.health === health);
  const options: { value: ReqHealth | "all"; label: string; count: number }[] = [
    { value: "all", label: "All", count: needs.length },
    ...healthCounts(needs)
      .filter((h) => h.count)
      .map((h) => ({ value: h.health, label: HEALTH[h.health].label, count: h.count })),
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div role="group" aria-label="Health" className="inline-flex w-fit max-w-full flex-wrap rounded-lg bg-muted p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={health === o.value}
            onClick={() => setHealth(o.value)}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium",
              health === o.value ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
            <span className="tabular">{o.count}</span>
          </button>
        ))}
      </div>
      <div role="region" aria-labelledby="needs-caption" tabIndex={0} className="relative overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-left">
          <caption id="needs-caption" className="sr-only">
            {title}
            {health === "all" ? "" : `: ${HEALTH[health].label}`}, most at risk first
          </caption>
          <thead>
            <tr className="border-b text-sm text-muted-foreground">
              <th scope="col" className={cn(cell, pinned, "font-medium")}>
                Requisition
              </th>
              <th scope="col" className={cn(cell, "font-medium")}>
                Health
              </th>
              <th scope="col" className={cn(cell, "text-right font-medium whitespace-nowrap")}>
                Open Positions
              </th>
              <th scope="col" className={cn(cell, "font-medium whitespace-nowrap")}>
                Target Start
              </th>
              <th scope="col" className={cn(cell, "text-right font-medium whitespace-nowrap")}>
                Days Open
              </th>
              <th scope="col" className={cn(cell, "font-medium")}>
                Pipeline
              </th>
              {showRecruiter ? (
                <th scope="col" className={cn(cell, "font-medium")}>
                  Recruiter
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ req, health: h, daysOpen, counts, active }) => (
              <tr key={req.id} className="border-b last:border-0">
                <th scope="row" className={cn(cell, pinned, "min-w-56 font-normal")}>
                  <Link href={`/team/requisition/?id=${req.id}`} className={cn(linkClass, "underline decoration-muted-foreground/60 hover:decoration-current")}>
                    {req.title}
                  </Link>
                  <span className="block text-sm text-muted-foreground">{req.department}</span>
                </th>
                <td className={cell}>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="whitespace-nowrap">
                      <HealthPill health={h} />
                    </span>
                    <PriorityPill priority={req.priority} />
                    {req.workerType === "contractor" ? <WorkerPill type="contractor" /> : null}
                  </div>
                </td>
                <td className={cn(cell, "tabular text-right whitespace-nowrap")}>
                  {openings(req)} of {req.headcount}
                </td>
                <td className={cn(cell, "whitespace-nowrap")}>{formatDay(req.targetStartDate)}</td>
                <td className={cn(cell, "tabular text-right")}>{daysOpen}</td>
                <td className={cn(cell, "text-sm whitespace-nowrap")}>
                  <span className="tabular font-medium">{active}</span> active
                  <span className="block text-muted-foreground">
                    <span className="tabular">{counts.interviewing}</span> interviewing, <span className="tabular">{counts.offer}</span>{" "}
                    {counts.offer === 1 ? "offer" : "offers"}
                  </span>
                </td>
                {showRecruiter ? <td className={cn(cell, "whitespace-nowrap")}>{req.recruiter}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compliance calendar
// ---------------------------------------------------------------------------

type ComplianceRow = ReturnType<typeof upcomingCompliance>[number];

const CADENCE_LABELS: Record<Cadence, string> = { "one-time": "One Time", monthly: "Monthly", quarterly: "Quarterly", annual: "Annual" };

type Bucket = "overdue" | "soon" | "later" | "done";
const bucketOf = (s: DueStatus): Bucket => (s === "overdue" ? "overdue" : s === "today" || s === "soon" ? "soon" : s === "done" ? "done" : "later");
const BUCKET_LABELS: Record<Bucket, string> = { overdue: "Overdue", soon: "Due in the next 14 days", later: "Later", done: "Done" };

export const complianceBuckets = (items: ComplianceRow[]) => {
  const out: Record<Bucket, ComplianceRow[]> = { overdue: [], soon: [], later: [], done: [] };
  for (const c of items) out[bucketOf(c.status)].push(c);
  return out;
};

const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short" });

/** The month and day, large, so the list reads like a calendar. The full date is in the text for screen readers. */
function DateTile({ date, muted }: { date: string; muted?: boolean }) {
  const d = fromDateString(date);
  return (
    <div aria-hidden="true" className={cn("grid w-14 shrink-0 place-items-center rounded-lg py-1.5", muted ? "bg-muted" : "bg-surface")}>
      <span className="text-sm font-medium text-muted-foreground uppercase">{monthFmt.format(d)}</span>
      <span className="tabular text-xl leading-tight font-semibold">{d.getDate()}</span>
    </div>
  );
}

function ComplianceItemRow({ c, today, onToggle, compact }: { c: ComplianceRow; today: string; onToggle?: (id: string) => void; compact?: boolean }) {
  return (
    <li className={cn("flex flex-wrap items-start gap-3 rounded-lg border p-3", c.doneAt && "bg-surface")}>
      <DateTile date={c.dueDate} muted={!!c.doneAt} />
      <div className="grid min-w-0 flex-1 basis-48 gap-1">
        <span className="font-medium">{c.title}</span>
        <span className="text-sm text-muted-foreground">
          <span className="sr-only">Due {formatLongDay(c.dueDate)}. </span>
          {CADENCE_LABELS[c.cadence]} · {OWNER_LABELS[c.owner]}
        </span>
        {compact ? null : <span className="text-sm text-muted-foreground">{c.detail}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DuePill status={c.status === "later" ? "later" : c.status} dueDate={c.dueDate} today={today} />
        {onToggle ? (
          <Button variant="outline" size="lg" aria-label={`${c.doneAt ? "Mark Not Done" : "Mark Done"}: ${c.title}`} onClick={() => onToggle(c.id)}>
            {c.doneAt ? "Mark Not Done" : "Mark Done"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** A plain-words count of what's overdue and coming up. */
export function complianceSummary(items: ComplianceRow[]): string {
  const b = complianceBuckets(items);
  const parts = [b.overdue.length ? `${b.overdue.length} overdue` : null, `${b.soon.length} due in the next 14 days`, `${b.later.length} later`].filter(
    Boolean,
  );
  return parts.join(", ");
}

export function CompliancePreview({ items, today }: { items: ComplianceRow[]; today: string }) {
  const open = items.filter((c) => !c.doneAt).slice(0, 3);
  return open.length ? (
    <ul className="grid gap-2">
      {open.map((c) => (
        <ComplianceItemRow key={c.id} c={c} today={today} compact />
      ))}
    </ul>
  ) : (
    <p className="text-muted-foreground">Every team compliance date is done.</p>
  );
}

/** Grouped by when it's due, so what's overdue and what's next stand apart from the rest of the year. */
export function ComplianceCalendar({ items, today, onToggle }: { items: ComplianceRow[]; today: string; onToggle: (id: string) => void }) {
  const b = complianceBuckets(items);
  return (
    <div className="grid gap-5">
      {(Object.keys(BUCKET_LABELS) as Bucket[])
        .filter((k) => b[k].length)
        .map((k) => (
          <section key={k} aria-labelledby={`compliance-${k}`} className="grid gap-2">
            <h3 id={`compliance-${k}`} className="font-semibold">
              {BUCKET_LABELS[k]} <span className="tabular font-normal text-muted-foreground">({b[k].length})</span>
            </h3>
            <ul className="grid gap-2">
              {b[k].map((c) => (
                <ComplianceItemRow key={c.id} c={c} today={today} onToggle={onToggle} />
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mentions and data handling
// ---------------------------------------------------------------------------

export function MentionsPreview({ doc, fullDoc, viewer, limit = 2 }: { doc: TeamDoc; fullDoc: TeamDoc; viewer: Viewer; limit?: number }) {
  const me = actorName(fullDoc, viewer);
  const notes = mentionsOf(doc, me).slice(0, limit);
  return notes.length ? (
    <ul className="grid gap-2">
      {notes.map((n) => {
        const s = subjectInfo(fullDoc, n.subject);
        return (
          <li key={n.id} className="grid gap-1 rounded-lg border p-3">
            <NoteMeta doc={fullDoc} note={n} />
            <NoteBody note={n} />
            {s ? (
              <Link href={s.href} className="inline-flex min-h-11 w-fit items-center text-sm font-medium underline underline-offset-4">
                {s.name}: {s.context}
              </Link>
            ) : null}
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="text-muted-foreground">No one has mentioned {me} yet.</p>
  );
}

export function DataHandling() {
  return (
    <ul className="grid list-disc gap-2 pl-5">
      <li>
        <span className="font-medium">Fictional people only.</span> Every name and email is invented, on reserved example domains. Don&apos;t enter real
        people&apos;s details.
      </li>
      <li>
        <span className="font-medium">No sensitive fields.</span> There&apos;s nowhere to enter Social Security numbers, bank details, birth dates or identity
        documents. Those belong in the HR and payroll systems, which encrypt them and control who can see them.
      </li>
      <li>
        <span className="font-medium">Stays in this tab.</span> The data lives in this browser tab and is gone when you close it. Nothing is sent to a server.
      </li>
      <li>
        <span className="font-medium">Roles are a preview.</span> Switching roles changes what you see, but only in this browser. A real system decides the role
        at sign-in, enforces it on the server and keeps an audit log of who viewed or changed each record.
      </li>
      <li>
        <span className="font-medium">Email and links.</span> The welcome email asks for nothing sensitive and opens in your own email app, where you review it
        before sending. Profile links are saved only if they&apos;re web addresses, so a link can&apos;t run code.
      </li>
      <li>
        <span className="font-medium">Pay.</span> Salary, pay rate and bill rate on the People page are visible to HR only.
      </li>
    </ul>
  );
}
