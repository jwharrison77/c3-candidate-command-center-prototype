"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FormatChip } from "@/components/c3/badges";
import {
  formatDayHeading,
  formatTimeWithZone,
  groupByDay,
  pastInterviews,
  relativeTime,
  upcomingInterviews,
} from "@/lib/derive";
import type { Interview } from "@/lib/schema";
import { useC3, useDoc, useNow } from "@/lib/store/context";

function InterviewItem({ iv }: { iv: Interview }) {
  const doc = useDoc();
  if (!doc) return null;
  const o = doc.opportunities.find((x) => x.id === iv.opportunityId);
  const start = new Date(iv.start);
  const end = new Date(start.getTime() + iv.durationMinutes * 60_000);
  const roundIdx = o?.interviewRounds.findIndex((r) => r.id === iv.roundId) ?? -1;
  const round = roundIdx >= 0 ? o?.interviewRounds[roundIdx] : undefined;
  return (
    <li className="grid gap-2 rounded-lg border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <time dateTime={iv.start} className="font-semibold">
          {relativeTime(start)}, {formatTimeWithZone(start)}
        </time>
        <span className="text-muted-foreground">
          to {formatTimeWithZone(end)} ({iv.durationMinutes} min)
        </span>
        <FormatChip format={iv.format} />
      </div>
      {o ? (
        <p>
          <Link href={`/opportunity/?id=${o.id}`} className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline">
            {o.company}
          </Link>
          <span className="text-muted-foreground"> · {o.roleTitle}</span>
        </p>
      ) : null}
      <dl className="grid gap-1 sm:grid-cols-[auto_1fr] sm:gap-x-4">
        {round && o ? (
          <>
            <dt className="text-muted-foreground">Round</dt>
            <dd>
              {round.name} (round {roundIdx + 1} of {o.interviewRounds.length})
            </dd>
          </>
        ) : null}
        {iv.interviewers.length ? (
          <>
            <dt className="text-muted-foreground">Interviewers</dt>
            <dd>{iv.interviewers.join(", ")}</dd>
          </>
        ) : null}
        {iv.prepNotes ? (
          <>
            <dt className="text-muted-foreground">Prep Notes</dt>
            <dd className="whitespace-pre-wrap">{iv.prepNotes}</dd>
          </>
        ) : null}
        {iv.outcome ? (
          <>
            <dt className="text-muted-foreground">Outcome</dt>
            <dd>{iv.outcome}</dd>
          </>
        ) : null}
      </dl>
    </li>
  );
}

function DayGroups({ items, now, headingLevel }: { items: Interview[]; now: Date; headingLevel: "h2" | "h3" }) {
  const H = headingLevel;
  return (
    <div className="grid gap-6">
      {groupByDay(items, (i) => new Date(i.start)).map((g) => (
        <section key={g.day.toISOString()} aria-label={formatDayHeading(g.day, now)} className="grid gap-2">
          <H className="text-base font-semibold">{formatDayHeading(g.day, now)}</H>
          <ul className="grid gap-2">
            {g.items.map((iv) => (
              <InterviewItem key={iv.id} iv={iv} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function InterviewsView() {
  const doc = useDoc();
  const now = useNow();
  const { openCommand } = useC3();
  if (!doc) return null;
  const upcoming = upcomingInterviews(doc, now);
  const past = pastInterviews(doc, now);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Interviews</h1>
          <p className="text-sm text-muted-foreground">Times shown in your time zone ({zone}).</p>
        </div>
        <Button size="lg" onClick={() => openCommand("schedule-interview")} disabled={!doc.opportunities.length}>
          Schedule Interview
        </Button>
      </div>

      <section aria-labelledby="upcoming-h" className="grid gap-3">
        <h2 id="upcoming-h" className="sr-only">
          Upcoming interviews
        </h2>
        {upcoming.length ? (
          <DayGroups items={upcoming} now={now} headingLevel="h3" />
        ) : (
          <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            <p>No upcoming interviews.</p>
            <p>When one is booked, press N and choose Schedule interview so it shows up here and on Today.</p>
          </div>
        )}
      </section>

      <Collapsible className="grid gap-3 border-t pt-4">
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="lg" className="group w-fit">
            <ChevronDown aria-hidden="true" className="motion-safe:transition-transform group-data-[state=open]:rotate-180" />
            Past Interviews ({past.length})
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          {past.length ? (
            <DayGroups items={past} now={now} headingLevel="h3" />
          ) : (
            <p className="text-sm text-muted-foreground">No past interviews yet.</p>
          )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
