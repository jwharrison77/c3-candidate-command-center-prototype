"use client";

import { useId } from "react";
import { CircleCheck } from "lucide-react";
import { NativeSelect } from "@/components/c3/field";
import { useC3 } from "@/lib/store/context";
import { OWNER_LABELS, stepProgress } from "@/lib/team/onboarding";
import { DEPARTMENT_LABELS, directory, withDepartment } from "@/lib/team/people";
import { canAssign, canCheckStep } from "@/lib/team/roles";
import type { Hire, OnboardingTask, TaskOwner, TaskStep } from "@/lib/team/schema";
import { useTeam } from "@/lib/team/store";
import { cn } from "@/lib/utils";

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** "Completed by Sam Reyes (IT) on Dec 9, 2026 at 3:41 PM", for the record. */
export function CompletedNote({ hire, item }: { hire: Hire; item: { doneAt?: string; completedBy?: string; completedAt?: string } }) {
  const { fullDoc } = useTeam();
  if (!item.doneAt || !fullDoc) return null;
  const at = item.completedAt ? new Date(item.completedAt) : null;
  const when = at && !Number.isNaN(at.getTime()) ? ` on ${dateFmt.format(at)} at ${timeFmt.format(at)}` : "";
  return (
    <span className="flex items-start gap-1.5 text-sm text-muted-foreground">
      <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        {item.completedBy ? `Completed by ${withDepartment(fullDoc, hire, item.completedBy)}${when}` : `Completed${when}`}
      </span>
    </span>
  );
}

/**
 * Choose who's responsible, from everyone who can take onboarding work. Each
 * name shows its department, and the task owner's department is listed first.
 */
export function AssigneeSelect({ hire, owner, value, itemTitle, onChange }: { hire: Hire; owner: TaskOwner; value?: string; itemTitle: string; onChange: (name: string) => void }) {
  const { fullDoc } = useTeam();
  const id = useId();
  if (!fullDoc) return null;
  const groups = directory(fullDoc, hire, owner);
  // Someone assigned before they left the directory still shows.
  const known = groups.some((g) => g.people.some((p) => p.name === value));
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        Assigned To<span className="sr-only">: {itemTitle}</span>
      </label>
      <NativeSelect id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">Unassigned</option>
        {value && !known ? <option value={value}>{value}</option> : null}
        {groups.map((g) => (
          <optgroup key={g.department} label={DEPARTMENT_LABELS[g.department]}>
            {g.people.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} ({DEPARTMENT_LABELS[p.department]})
              </option>
            ))}
          </optgroup>
        ))}
      </NativeSelect>
    </div>
  );
}

/** "Assigned to Sam Reyes (IT)", for people who can't change it. */
export function AssigneeText({ hire, name }: { hire: Hire; name?: string }) {
  const { fullDoc } = useTeam();
  return <span className="text-sm text-muted-foreground">{name && fullDoc ? `Assigned to ${withDepartment(fullDoc, hire, name)}` : "Unassigned"}</span>;
}

/**
 * The parts of a shared task, each with its team and the person responsible.
 * People check off their own steps; the task is done when every step is.
 */
export function TaskSteps({ hire, task }: { hire: Hire; task: OnboardingTask }) {
  const { done, total } = stepProgress(task);
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">
        <span className="tabular">
          {done} of {total}
        </span>{" "}
        steps done
      </p>
      <ul className="grid gap-2" aria-label={`Steps for ${task.title}`}>
        {task.steps!.map((s) => (
          <Step key={s.id} hire={hire} task={task} step={s} />
        ))}
      </ul>
    </div>
  );
}

function Step({ hire, task, step: s }: { hire: Hire; task: OnboardingTask; step: TaskStep }) {
  const { viewer, toggleStep, assignStep } = useTeam();
  const { announce } = useC3();
  const mine = canCheckStep(viewer, s);
  const assignable = canAssign(viewer);

  return (
    <li className={cn("grid gap-2 rounded-lg border border-dashed p-3 sm:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)] sm:items-center", s.doneAt && "bg-surface")}>
      <label className={cn("flex min-h-11 items-start gap-3", mine ? "cursor-pointer" : "cursor-not-allowed")}>
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-[var(--insight)]"
          checked={!!s.doneAt}
          disabled={!mine}
          onChange={() => {
            const r = toggleStep(hire.id, task.id, s.id);
            if (!r) return;
            announce(
              !r.done ? `${r.title}: not done` : r.taskDone ? `${r.title}: done. ${r.task}: all steps done` : `${r.title}: done. ${r.left} ${r.left === 1 ? "step" : "steps"} left`,
            );
          }}
        />
        <span className="grid gap-0.5">
          <span className={cn("font-medium", s.doneAt && "text-muted-foreground line-through")}>{s.title}</span>
          <span className="text-sm text-muted-foreground">
            {OWNER_LABELS[s.owner]}
            {mine ? "" : " (View Only)"}
          </span>
          {assignable ? null : <AssigneeText hire={hire} name={s.assignee} />}
          <CompletedNote hire={hire} item={s} />
        </span>
      </label>
      {assignable ? (
        <div className="pl-8 sm:pl-0">
          <AssigneeSelect
            hire={hire}
            owner={s.owner}
            value={s.assignee}
            itemTitle={s.title}
            onChange={(name) => {
              assignStep(hire.id, task.id, s.id, name);
              announce(name ? `${s.title} assigned to ${name}` : `${s.title} unassigned`);
            }}
          />
        </div>
      ) : null}
    </li>
  );
}
