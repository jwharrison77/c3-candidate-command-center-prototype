"use client";

import type { ReactNode } from "react";
import {
  AlarmClock,
  BriefcaseBusiness,
  CalendarClock,
  CircleCheck,
  FlaskConical,
  Hourglass,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { useC3 } from "@/lib/store/context";
import type { DueStatus } from "@/lib/team/derive";
import { daysBetween, fromDateString, WORKER_LABELS } from "@/lib/team/onboarding";
import type { OnboardingTask, WorkerType } from "@/lib/team/schema";
import { ruleSource, RULES_CHECKED_AT, STATE_RULES, WORK_STATES, type WorkState } from "@/lib/team/state-rules";
import { Field, NativeSelect } from "@/components/c3/field";
import { useTeam } from "@/lib/team/store";

/** Shared pieces for the Hiring Team demo. Status always pairs an icon with words. */

const dateFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });
const longDateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export const formatDay = (s: string) => dateFmt.format(fromDateString(s));
const shortDateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
export const formatShortDay = (s: string) => shortDateFmt.format(fromDateString(s));
export const formatLongDay = (s: string) => longDateFmt.format(fromDateString(s));

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function DuePill({ status, dueDate, today }: { status: DueStatus; dueDate: string; today: string }) {
  const days = daysBetween(today, dueDate);
  switch (status) {
    case "done":
      return <Pill tone="win" icon={CircleCheck}>Done</Pill>;
    case "overdue":
      return <Pill tone="stale" icon={AlarmClock}>{`${plural(-days, "Day")} Overdue`}</Pill>;
    case "today":
      return <Pill tone="me" icon={CalendarClock}>Due Today</Pill>;
    case "soon":
      return <Pill tone="them" icon={Hourglass}>{days === 1 ? "Due Tomorrow" : `Due in ${plural(days, "Day")}`}</Pill>;
    default:
      return <Pill tone="chip" icon={CalendarClock}>{`Due ${formatDay(dueDate)}`}</Pill>;
  }
}

export function CompliancePill() {
  return <Pill tone="notice" icon={ShieldCheck}>Compliance</Pill>;
}

export function WorkerPill({ type }: { type: WorkerType }) {
  return (
    <Pill tone="chip" icon={type === "employee" ? UserRoundCheck : BriefcaseBusiness}>
      {WORKER_LABELS[type]}
    </Pill>
  );
}

export function SectionCard({ id, title, description, action, children }: { id: string; title: string; description?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 id={`${id}-h`} className="text-xl font-semibold tracking-tight">
            {title}
          </h2>
          {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Says plainly that this is fictional data, kept for this tab only, with a way to start over. */
export function TeamBanner() {
  const { reset } = useTeam();
  const { announce } = useC3();
  return (
    <section aria-label="Hiring Team demo" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-notice-bg px-4 py-3 text-notice-fg">
      <p className="flex min-w-0 grow basis-64 items-start gap-2 font-medium">
        <FlaskConical aria-hidden="true" className="mt-1 size-4 shrink-0" />
        <span>
          Hiring Team demo: a fictional company and people. Changes last until you close this tab. Compliance dates are illustrative, not legal advice.
        </span>
      </p>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          reset();
          announce("Hiring Team demo reset");
        }}
      >
        Reset Demo
      </Button>
    </section>
  );
}

/** Work state picker, ordered by name. Remote roles use the state where the person works. */
export function WorkStateField({ value, onChange, hint }: { value: WorkState; onChange: (v: WorkState) => void; hint?: string }) {
  const states = [...WORK_STATES].sort((a, b) => STATE_RULES[a].name.localeCompare(STATE_RULES[b].name));
  return (
    <Field label="Work State" hint={hint ?? "Sets the state rules. For remote roles, use the state where the person works"}>
      {(p) => (
        <NativeSelect {...p} name="workState" value={value} onChange={(e) => onChange(e.target.value as WorkState)}>
          {states.map((st) => (
            <option key={st} value={st}>
              {STATE_RULES[st].name}
            </option>
          ))}
        </NativeSelect>
      )}
    </Field>
  );
}

/** Where a state-based task comes from: the state, its official source and when it was checked. */
export function RuleNote({ task }: { task: OnboardingTask }) {
  if (!task.rule) return null;
  const source = ruleSource(task.rule.state, task.rule.key);
  return (
    <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
      <span>
        {STATE_RULES[task.rule.state].name} rule, checked {formatLongDay(RULES_CHECKED_AT)}
      </span>
      {source ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4">
          Source<span className="sr-only">: {source.label} (opens in a new tab)</span>
        </a>
      ) : null}
      {task.suggestedDate ? <span>The state sets no fixed deadline for new hires, so this due date is a suggestion.</span> : null}
    </span>
  );
}
