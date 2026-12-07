"use client";

import { useId } from "react";
import { NativeSelect } from "@/components/c3/field";
import { useC3 } from "@/lib/store/context";
import { OWNER_LABELS, stepProgress } from "@/lib/team/onboarding";
import { canAssign, canCheckStep } from "@/lib/team/roles";
import { MEMBER_GROUPS, type Hire, type MemberGroup, type OnboardingTask, type TaskStep } from "@/lib/team/schema";
import { useTeam } from "@/lib/team/store";
import { cn } from "@/lib/utils";

const isGroup = (owner: string): owner is MemberGroup => (MEMBER_GROUPS as readonly string[]).includes(owner);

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
  const { fullDoc, viewer, toggleStep, assignStep } = useTeam();
  const { announce } = useC3();
  const selectId = useId();
  const mine = canCheckStep(viewer, s);
  const assignable = canAssign(viewer) && isGroup(s.owner);
  const people = (fullDoc?.members ?? []).filter((m) => m.group === s.owner);

  return (
    <li className={cn("grid gap-2 rounded-lg border border-dashed p-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,15rem)] sm:items-center", s.doneAt && "bg-surface")}>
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
            {assignable ? "" : ` · ${s.assignee ?? "Unassigned"}`}
            {mine ? "" : " (View Only)"}
          </span>
        </span>
      </label>
      {assignable ? (
        <div className="grid gap-1 pl-8 sm:pl-0">
          <label htmlFor={selectId} className="text-sm font-medium">
            Assigned To<span className="sr-only">: {s.title}</span>
          </label>
          <NativeSelect
            id={selectId}
            value={s.assignee ?? ""}
            onChange={(e) => {
              assignStep(hire.id, task.id, s.id, e.target.value);
              announce(e.target.value ? `${s.title} assigned to ${e.target.value}` : `${s.title} unassigned`);
            }}
          >
            <option value="">Unassigned</option>
            {people.map((m) => (
              <option key={m.id} value={m.name}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}
    </li>
  );
}
