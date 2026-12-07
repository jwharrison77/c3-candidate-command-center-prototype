"use client";

import { useRef, useState, type FormEvent } from "react";
import { AlarmClock, CalendarCheck, CircleCheck, ClipboardCheck, ExternalLink, FileSignature, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { CompHidden, useHideComp } from "@/components/c3/comp";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/c3/field";
import { BenefitsExplainer } from "@/components/c3/offers/benefits";
import { StartDetailsDialog } from "@/components/c3/onboarding/stage-dialogs";
import { CONTACT_TYPE_LABELS, compSummary, findStage, formatDate, parseDue } from "@/lib/derive";
import { agreementProgress, checklistProgress, isAgreement, sortAgreements, taxNote, tasksFor } from "@/lib/onboarding/checklist";
import { sensitiveError } from "@/lib/onboarding/sensitive";
import { daysBetween, toDateString } from "@/lib/team/onboarding";
import {
  ONBOARDING_CATEGORIES,
  TASK_OWNERS,
  TASK_STATUSES,
  type OnboardingCategory,
  type OnboardingTask,
  type Opportunity,
  type TaskOwner,
  type TaskStatus,
} from "@/lib/schema";
import { useActions, useC3, useDoc, useNow } from "@/lib/store/context";

export const OWNER_LABELS: Record<TaskOwner, string> = { me: "You", employer: "Employer", both: "You and Employer" };

/** Due status with an icon and words, never colour alone. */
export function TaskDue({ task, today }: { task: OnboardingTask; today: string }) {
  if (!task.dueDate) return null;
  const date = formatDate(parseDue(task.dueDate.slice(0, 10)));
  if (task.status === "Done") return <span className="text-sm text-muted-foreground">Due {date}</span>;
  const days = daysBetween(today, task.dueDate.slice(0, 10));
  if (days < 0)
    return (
      <Pill tone="stale" icon={AlarmClock}>
        Overdue by {-days} {days === -1 ? "Day" : "Days"}
      </Pill>
    );
  if (days === 0)
    return (
      <Pill tone="me" icon={AlarmClock}>
        Due Today
      </Pill>
    );
  if (days <= 2)
    return (
      <Pill tone="me" icon={AlarmClock}>
        Due in {days} {days === 1 ? "Day" : "Days"}
      </Pill>
    );
  return <span className="text-sm text-muted-foreground">Due {date}</span>;
}

export function OnboardingChecklist({ opp }: { opp: Opportunity }) {
  const doc = useDoc();
  const now = useNow();
  const hideComp = useHideComp();
  const { guard } = useActions();
  const [setup, setSetup] = useState(false);
  const setupButton = useRef<HTMLButtonElement>(null);
  if (!doc) return null;

  const tasks = tasksFor(doc, opp.id);
  const placed = findStage(doc, opp.stageId)?.group === "placed";

  if (!tasks.length) {
    return (
      <section aria-labelledby={`onboarding-${opp.id}`} className="grid gap-4 rounded-lg border border-dashed p-5">
        <h3 id={`onboarding-${opp.id}`} className="flex items-center gap-2 text-xl font-semibold">
          <ClipboardCheck aria-hidden="true" className="size-5 text-insight" />
          Onboarding checklist
        </h3>
        <p>
          The checklist tracks the steps between accepting an offer and your first weeks: agreements, tax and eligibility forms, payroll and benefits. There
          isn&apos;t one yet{placed ? "." : " because this opportunity hasn't reached Offer Accepted."}
        </p>
        {placed ? (
          <>
            <div>
              <Button ref={setupButton} onClick={() => setSetup(true)}>
                <ClipboardCheck aria-hidden="true" />
                Set Up Onboarding
              </Button>
            </div>
            <StartDetailsDialog
              opportunity={setup ? opp : null}
              returnTo={setupButton}
              confirmLabel="Create Checklist"
              onCancel={() => setSetup(false)}
              onConfirm={(details) => {
                setSetup(false);
                guard(
                  (r) => r.acceptOffer(opp.id, details),
                  (res) => `Checklist created with ${res.tasks.length} tasks. Filled in from this opportunity: ${res.carriedOver.join(", ")}`,
                );
              }}
            />
          </>
        ) : (
          <p className="text-muted-foreground">Move it to Offer Accepted and C3 builds the checklist from your start date and work state.</p>
        )}
      </section>
    );
  }

  const today = toDateString(now);
  const progress = checklistProgress(doc, opp, now);
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const contacts = opp.contactIds.map((id) => doc.contacts.find((c) => c.id === id)).filter((c) => !!c);
  const info = opp.onboarding;
  const groups = ONBOARDING_CATEGORIES.map((category) => ({ category, tasks: tasks.filter((t) => t.category === category) })).filter((g) => g.tasks.length);

  return (
    <div className="grid gap-8">
      <section aria-labelledby={`onboarding-${opp.id}`} className="grid gap-4 rounded-lg border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="grid gap-1">
            <h3 id={`onboarding-${opp.id}`} className="text-xl font-semibold">
              Onboarding checklist
            </h3>
            <p className="tabular font-medium" id={`onboarding-progress-${opp.id}`}>
              {progress.label}
            </p>
          </div>
          {info && progress.startsIn !== undefined ? (
            <div className="grid justify-items-end text-right">
              <span className="tabular text-3xl font-semibold">{progress.startsIn >= 0 ? progress.startsIn : 0}</span>
              <span className="text-sm text-muted-foreground">
                {progress.startsIn > 0
                  ? `${progress.startsIn === 1 ? "day" : "days"} until you start`
                  : progress.startsIn === 0
                    ? "You start today"
                    : "Started"}{" "}
                · {formatDate(parseDue(info.startDate.slice(0, 10)))}
              </span>
            </div>
          ) : null}
        </div>
        <div
          role="progressbar"
          aria-labelledby={`onboarding-progress-${opp.id}`}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.done}
          aria-valuetext={progress.valueText}
          className="h-3 w-full overflow-hidden rounded-full bg-muted outline outline-1 -outline-offset-1 outline-border"
        >
          <div className="h-full rounded-full bg-up motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${pct}%` }} />
        </div>

        {info ? (
          <div className="grid gap-2 rounded-lg bg-muted/50 p-3 text-sm">
            <p className="font-medium">Filled in from this opportunity: {info.carriedOver.join(", ")}</p>
            <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)]">
              <dt className="text-muted-foreground">Role</dt>
              <dd>
                {opp.roleTitle} at {opp.company}
              </dd>
              {contacts.length ? (
                <>
                  <dt className="text-muted-foreground">Contacts</dt>
                  <dd>{contacts.map((c) => `${c.name} (${CONTACT_TYPE_LABELS[c.type]})`).join(", ")}</dd>
                </>
              ) : null}
              {opp.comp ? (
                <>
                  <dt className="text-muted-foreground">Comp</dt>
                  <dd>{hideComp ? <CompHidden /> : (compSummary(opp.comp) ?? "Not recorded")}</dd>
                </>
              ) : null}
              {info.portalUrl ? (
                <>
                  <dt className="text-muted-foreground">Portal</dt>
                  <dd>
                    <a
                      href={info.portalUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex min-h-6 items-center gap-1 break-all underline underline-offset-2"
                    >
                      {info.portalUrl}
                      <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </dd>
                </>
              ) : null}
            </dl>
          </div>
        ) : null}
      </section>

      {groups.map(({ category, tasks: group }) => (
        <TaskGroup key={category} opp={opp} category={category} tasks={group} today={today} />
      ))}

      <AddTaskForm opp={opp} />
    </div>
  );
}

function TaskGroup({ opp, category, tasks, today }: { opp: Opportunity; category: OnboardingCategory; tasks: OnboardingTask[]; today: string }) {
  const id = `group-${opp.id}-${category.replace(/\s+/g, "-").toLowerCase()}`;
  const agreements = category === "Agreements";
  const list = agreements ? sortAgreements(tasks) : tasks;
  const done = tasks.filter((t) => t.status === "Done").length;
  const note = category === "Tax" && opp.onboarding ? taxNote(opp.onboarding.workState) : null;
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={id} className="text-lg font-semibold">
          {category}
        </h3>
        <span className="tabular text-sm text-muted-foreground">{agreements ? agreementProgress(tasks).label : `${done} of ${tasks.length} done`}</span>
      </div>
      <ul className="grid gap-2">
        {list.map((t) => (
          <TaskRow key={t.id} task={t} today={today} opp={opp} />
        ))}
      </ul>
      {note ? (
        <div className="grid gap-1 text-sm">
          <p>{note.text}</p>
          <p className="text-muted-foreground">State rules last reviewed: {formatDate(parseDue(note.lastReviewed))}. Confirm with your employer.</p>
        </div>
      ) : null}
    </section>
  );
}

function TaskRow({ task, today, opp }: { task: OnboardingTask; today: string; opp: Opportunity }) {
  const { guard } = useActions();
  const { announce } = useC3();
  const [benefits, setBenefits] = useState(false);
  const done = task.status === "Done";
  const checkId = `task-${task.id}`;
  const agreement = isAgreement(task);

  const setStatus = (status: TaskStatus) =>
    guard(
      (r) => r.updateOnboardingTask(task.id, { status }),
      () => (status === "Done" ? `${task.title} done` : `${task.title} marked ${status}`),
    );

  return (
    <li className="grid gap-2 rounded-lg border p-3" data-task-key={task.key}>
      <div className="flex items-start gap-3">
        <input
          id={checkId}
          type="checkbox"
          checked={done}
          onChange={(e) => setStatus(e.target.checked ? "Done" : "Not started")}
          className="mt-0.5 size-6 shrink-0 accent-[var(--up)]"
          aria-describedby={`${checkId}-meta`}
        />
        <div className="grid min-w-0 flex-1 gap-1">
          <label htmlFor={checkId} className={done ? "font-medium text-muted-foreground line-through" : "font-medium"}>
            {task.title}
          </label>
          <div id={`${checkId}-meta`} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{OWNER_LABELS[task.owner]}</span>
            <TaskDue task={task} today={today} />
            {done ? (
              <span className="inline-flex items-center gap-1">
                <CircleCheck aria-hidden="true" className="size-4 text-up" />
                Done
              </span>
            ) : task.status !== "Not started" ? (
              <span>{task.status}</span>
            ) : null}
            {agreement && task.signedDate ? (
              <span className="inline-flex items-center gap-1">
                <FileSignature aria-hidden="true" className="size-4" />
                Signed {formatDate(parseDue(task.signedDate.slice(0, 10)))}
              </span>
            ) : null}
          </div>
          {task.guidance ? <p className="text-sm">{task.guidance}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-9">
        {agreement && !task.signedDate ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              guard(
                (r) => r.markSigned(task.id, today),
                () => `${task.title}: signed ${formatDate(parseDue(today))}`,
              )
            }
          >
            <FileSignature aria-hidden="true" />
            Mark Signed<span className="sr-only">: {task.title}</span>
          </Button>
        ) : null}
        {task.portalUrl ? (
          <Button asChild size="sm" variant="ghost">
            <a href={task.portalUrl} target="_blank" rel="noreferrer noopener">
              <ExternalLink aria-hidden="true" />
              Open Portal<span className="sr-only"> for {task.title} (opens in a new tab)</span>
            </a>
          </Button>
        ) : null}
        {task.key === "benefits" ? (
          <Button size="sm" variant="ghost" onClick={() => setBenefits(true)}>
            <CalendarCheck aria-hidden="true" />
            Explain My Benefits
          </Button>
        ) : null}
      </div>
      {benefits ? <BenefitsExplainer opp={opp} open onOpenChange={setBenefits} /> : null}
      <details className="pl-9">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
          Edit Task<span className="sr-only">: {task.title}</span>
        </summary>
        <TaskEditor
          task={task}
          onSaved={(t) => announce(`Saved ${t.title}`)}
          onRemove={() =>
            guard(
              (r) => r.deleteOnboardingTask(task.id),
              () => `${task.title} removed`,
            )
          }
        />
      </details>
    </li>
  );
}

function TaskEditor({ task, onSaved, onRemove }: { task: OnboardingTask; onSaved: (t: OnboardingTask) => void; onRemove: () => void }) {
  const { guard } = useActions();
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [due, setDue] = useState(task.dueDate?.slice(0, 10) ?? "");
  const [notes, setNotes] = useState(task.notes ?? "");
  const [portal, setPortal] = useState(task.portalUrl ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const notesError = sensitiveError(notes);
    if (notesError) next.notes = notesError;
    const url = portal.trim();
    if (url && !/^https?:\/\//i.test(url)) next.portal = "Enter a web address that starts with https://.";
    else if (sensitiveError(url)) next.portal = sensitiveError(url)!;
    setErrors(next);
    if (Object.keys(next).length) return;
    const saved = guard((r) =>
      r.updateOnboardingTask(task.id, { status, dueDate: due || undefined, notes: notes.trim() || undefined, portalUrl: url || undefined }),
    );
    if (saved) onSaved(saved);
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 pt-2 pb-1" aria-label={`Edit ${task.title}`}>
      <div className="field-grid grid gap-x-4 gap-y-4 sm:grid-cols-2">
        <Field label="Status">
          {(p) => (
            <NativeSelect {...p} value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
              {TASK_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Due Date">{(p) => <TextInput {...p} type="date" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
        <Field label="Portal Link" error={errors.portal} className="sm:col-span-2">
          {(p) => <TextInput {...p} type="url" value={portal} onChange={(e) => setPortal(e.target.value)} />}
        </Field>
        <Field
          label="Notes"
          hint="Track progress only. Keep ID numbers, bank details and tax figures in the employer's portal."
          error={errors.notes}
          className="sm:col-span-2"
        >
          {(p) => <TextArea {...p} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          Save Task
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onRemove}>
          <Trash2 aria-hidden="true" />
          Remove Task
        </Button>
      </div>
    </form>
  );
}

function AddTaskForm({ opp }: { opp: Opportunity }) {
  const { guard } = useActions();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<OnboardingCategory>("Agreements");
  const [owner, setOwner] = useState<TaskOwner>("me");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      aria-labelledby={`add-task-${opp.id}`}
      className="grid gap-4 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const t = title.trim();
        if (!t) return setError("Enter what needs doing, like Sign the remote work policy.");
        const sensitive = sensitiveError(t);
        if (sensitive) return setError(sensitive);
        setError(undefined);
        const added = guard(
          (r) => r.addOnboardingTask({ opportunityId: opp.id, title: t, category, owner, dueDate: due || undefined, status: "Not started" }),
          () => `Added ${t}`,
        );
        if (added) {
          setTitle("");
          setDue("");
        }
      }}
    >
      <h3 id={`add-task-${opp.id}`} className="font-semibold">
        Add a task
      </h3>
      <p className="text-sm text-muted-foreground">For example, a custom policy to sign. Tasks in Agreements get a Mark Signed action.</p>
      <div className="field-grid grid gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Task" required error={error} className="sm:col-span-2 lg:col-span-1">
          {(p) => <TextInput {...p} value={title} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <Field label="Category">
          {(p) => (
            <NativeSelect {...p} value={category} onChange={(e) => setCategory(e.target.value as OnboardingCategory)}>
              {ONBOARDING_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Owner">
          {(p) => (
            <NativeSelect {...p} value={owner} onChange={(e) => setOwner(e.target.value as TaskOwner)}>
              {TASK_OWNERS.map((o) => (
                <option key={o} value={o}>
                  {OWNER_LABELS[o]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Due Date">{(p) => <TextInput {...p} type="date" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
      </div>
      <div>
        <Button type="submit" variant="outline">
          <Plus aria-hidden="true" />
          Add Task
        </Button>
      </div>
    </form>
  );
}
