"use client";

import Link from "next/link";
import { AlarmClock, CircleCheck, Flame, Pause, TriangleAlert, type LucideIcon } from "lucide-react";
import { Pill } from "@/components/c3/badges";
import { formatDay, WorkerPill } from "@/components/team/parts";
import { openings, type ReqHealth, type ReqSummary } from "@/lib/team/derive";
import type { Priority } from "@/lib/team/schema";

export const HEALTH: Record<ReqHealth, { tone: "stale" | "hold" | "win" | "chip"; icon: LucideIcon; label: string }> = {
  overdue: { tone: "stale", icon: AlarmClock, label: "Past Target Start" },
  "at-risk": { tone: "hold", icon: TriangleAlert, label: "At Risk" },
  "on-track": { tone: "win", icon: CircleCheck, label: "On Track" },
  "on-hold": { tone: "chip", icon: Pause, label: "On Hold" },
  filled: { tone: "win", icon: CircleCheck, label: "Filled" },
};

const PRIORITY: Record<Priority, string> = {
  critical: "Critical",
  high: "High Priority",
  normal: "Normal Priority",
};

export function HealthPill({ health }: { health: ReqHealth }) {
  const h = HEALTH[health];
  return (
    <Pill tone={h.tone} icon={h.icon}>
      {h.label}
    </Pill>
  );
}

export function PriorityPill({ priority }: { priority: Priority }) {
  if (priority === "normal") return null;
  return (
    <Pill tone={priority === "critical" ? "stale" : "hold"} icon={Flame}>
      {PRIORITY[priority]}
    </Pill>
  );
}

/** One requisition: health, openings, dates and its pipeline, linking to the detail page. */
export function ReqCard({ summary, headingLevel = 3 }: { summary: ReqSummary; headingLevel?: 2 | 3 }) {
  const { req, health, daysOpen, counts } = summary;
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <li className="grid content-start gap-3 rounded-lg border bg-card p-4">
      <div className="grid gap-0.5">
        <Heading className="font-semibold">
          <Link href={`/team/requisition/?id=${req.id}`} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
            {req.title}
          </Link>
        </Heading>
        <p className="text-sm text-muted-foreground">
          {req.department} · {req.location}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <HealthPill health={health} />
        <PriorityPill priority={req.priority} />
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
          {counts.applied} applied, {counts.screening} screening, {counts.interviewing} interviewing, {counts.offer} {counts.offer === 1 ? "offer" : "offers"}
        </span>
      </p>
    </li>
  );
}
