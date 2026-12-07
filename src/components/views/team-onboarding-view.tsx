"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { ChevronDown, ListChecks, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, NativeSelect, TextInput } from "@/components/c3/field";
import { CompliancePill, DuePill, formatDay, formatLongDay, RuleNote, SectionCard, WorkerPill, WorkStateField } from "@/components/team/parts";
import { NotesButton } from "@/components/team/notes";
import { AssigneeSelect, AssigneeText, CompletedNote, TaskSteps } from "@/components/team/task-steps";
import { WelcomeEmailButton } from "@/components/team/welcome-email-dialog";
import { isEmail } from "@/lib/team/welcome-email";
import { useC3 } from "@/lib/store/context";
import { hireProgress, taskStatus } from "@/lib/team/derive";
import { addDays, OWNER_LABELS, PHASE_LABELS, templateFor } from "@/lib/team/onboarding";
import { stateName, type WorkState } from "@/lib/team/state-rules";
import { ONBOARDING_PHASES, WORKER_TYPES, type Hire, type WorkerType } from "@/lib/team/schema";
import { canAddHire, canAssign, canCheckTask, type Role } from "@/lib/team/roles";
import { useTeam } from "@/lib/team/store";
import { cn } from "@/lib/utils";

const INTROS: Record<Role, string> = {
  "hr-admin": "Every new employee and contractor, from signed offer to their 90-day review.",
  recruiter: "",
  "hiring-manager": "Your new hires, from signed offer to their 90-day review. Check off the tasks you own; the rest show who's responsible.",
  it: "Equipment and access tasks for every new hire. Other teams' tasks are left out of this view.",
};

type Filter = "all" | "employee" | "contractor" | "overdue";
const FILTERS: Record<Filter, string> = { all: "All", employee: "Employees", contractor: "Contractors", overdue: "Has Overdue" };

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

/** The hire id in a #hire-<id> link, read as an external store so client navigation picks it up. */
function useHireHash(): string | null {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const m = hash.match(/^#hire-(.+)$/);
  return m ? m[1] : null;
}

export function TeamOnboardingView() {
  const { doc, today, viewer } = useTeam();
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const hashId = useHireHash();
  const ready = !!doc;

  useEffect(() => {
    const target = justAdded ?? hashId;
    if (ready && target) requestAnimationFrame(() => document.getElementById(`hire-${target}`)?.scrollIntoView({ block: "start" }));
  }, [ready, hashId, justAdded]);

  if (!doc) return <p className="text-sm text-muted-foreground" role="status">Loading the Hiring Team demo…</p>;

  const hires = [...doc.hires]
    .map((h) => ({ hire: h, progress: hireProgress(h, today) }))
    .filter(({ hire, progress }) => (filter === "all" ? true : filter === "overdue" ? progress.overdue > 0 : hire.workerType === filter))
    // Most overdue first, then the soonest start.
    .sort((a, b) => b.progress.overdue - a.progress.overdue || a.hire.startDate.localeCompare(b.hire.startDate));

  return (
    <div className="mx-auto grid w-full max-w-4xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">Onboarding</h1>
          <p className="text-muted-foreground">{INTROS[viewer.role]}</p>
        </div>
        {canAddHire(viewer) ? (
          <Button size="lg" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            <UserPlus aria-hidden="true" />
            Add New Hire
          </Button>
        ) : null}
      </div>

      {adding && canAddHire(viewer) ? (
        <NewHireForm
          onDone={(id) => {
            setAdding(false);
            if (id) {
              setFilter("all");
              setJustAdded(id);
            }
          }}
        />
      ) : null}

      <div role="group" aria-label="Show" className="inline-flex w-fit flex-wrap rounded-lg bg-muted p-1">
        {(Object.keys(FILTERS) as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn("min-h-11 rounded-md px-3 text-sm font-medium", filter === f ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}
          >
            {FILTERS[f]}
          </button>
        ))}
      </div>

      {hires.length ? (
        <ul className="grid gap-4" aria-label="New hires">
          {hires.map(({ hire }) => (
            <HireCard key={`${hire.id}${hire.id === hashId || hire.id === justAdded ? "-linked" : ""}`} hire={hire} defaultOpen={hire.id === hashId || hire.id === justAdded} />
          ))}
        </ul>
      ) : (
        <div className="grid gap-1 rounded-lg border border-dashed bg-card p-4">
          <p className="font-medium">No one matches this filter</p>
          <p className="text-muted-foreground">
            {doc.hires.length
              ? "Choose All to see everyone."
              : viewer.role === "hiring-manager"
                ? "You have no new hires yet. Their checklists appear here once a recruiter hires someone for one of your requisitions."
                : "No one is onboarding right now. Checklists appear here when someone is hired."}
          </p>
        </div>
      )}

      {viewer.role === "it" ? null : (
        <SectionCard id="why" title="Why employees and contractors get different checklists">
          <ul className="grid list-disc gap-2 pl-5">
            <li>Employees complete Form I-9 to confirm they can work in the US: Section 1 by their first day, and the employer verifies documents within 3 business days. They also give a Form W-4 for payroll withholding and enroll in benefits.</li>
            <li>Contractors aren&apos;t on payroll, so there&apos;s no I-9 or W-4. They give a Form W-9 so the company can file Form 1099-NEC, and the role gets a worker classification review first, because treating an employee as a contractor brings back taxes and penalties.</li>
            <li>
              Deadlines come from the start date. The I-9 counts business days. State steps, like the withholding form, the new-hire report window and required
              training, follow the work state&apos;s rules, and each one links to its official source. They aren&apos;t legal advice.{" "}
              <Link href="/team/state-rules/" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
                See All State Rules
              </Link>
            </li>
          </ul>
        </SectionCard>
      )}
    </div>
  );
}

function HireCard({ hire, defaultOpen }: { hire: Hire; defaultOpen: boolean }) {
  const { today, toggleTask, assignTask, viewer } = useTeam();
  const { announce } = useC3();
  const [open, setOpen] = useState(defaultOpen);
  const p = hireProgress(hire, today);
  const pct = Math.round((p.done / p.total) * 100);
  const start =
    p.startsIn > 1 ? `Starts in ${p.startsIn} days, ${formatDay(hire.startDate)}` : p.startsIn === 1 ? "Starts tomorrow" : p.startsIn === 0 ? "Starts today" : `Started ${formatDay(hire.startDate)}, day ${1 - p.startsIn}`;

  return (
    <li id={`hire-${hire.id}`} className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h2 className="text-lg font-semibold">{hire.name}</h2>
          <p className="text-sm text-muted-foreground">
            {hire.role} · {hire.department} · Manager: {hire.manager} · Works in {stateName(hire.workState)}
          </p>
          <p className="text-sm">
            {start}
            {hire.endDate ? <span className="text-muted-foreground"> · Contract ends {formatLongDay(hire.endDate)}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <WorkerPill type={hire.workerType} />
          {p.overdue ? <DuePill status="overdue" dueDate={earliestOverdue(hire, today)} today={today} /> : null}
          {p.overdueCompliance ? <CompliancePill /> : null}
        </div>
      </div>

      <div className="grid gap-1.5">
        <div className="flex justify-between text-sm">
          <span>
            <span className="tabular font-medium">
              {p.done} of {p.total}
            </span>{" "}
            tasks done
          </span>
          <span className="text-muted-foreground">
            {p.overdue ? `${p.overdue} overdue` : "Nothing overdue"}
          </span>
        </div>
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-insight" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <Collapsible open={open} onOpenChange={setOpen} className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <CollapsibleTrigger asChild>
            <Button variant="outline" size="lg" className="w-fit">
              <ChevronDown aria-hidden="true" className={cn("motion-safe:transition-transform", open && "rotate-180")} />
              {open ? "Hide Checklist" : "Show Checklist"}
            </Button>
          </CollapsibleTrigger>
          <NotesButton subject={{ kind: "hire", id: hire.id }} name={hire.name} />
        </div>
        <CollapsibleContent className="grid gap-5">
          {ONBOARDING_PHASES.map((phase) => {
            const tasks = hire.tasks.filter((t) => t.phase === phase);
            if (!tasks.length) return null;
            return (
              <section key={phase} aria-labelledby={`${hire.id}-${phase}`} className="grid gap-2">
                <h3 id={`${hire.id}-${phase}`} className="font-semibold">
                  {PHASE_LABELS[phase]}
                </h3>
                <ul className="grid gap-2">
                  {tasks.map((t) => {
                    const status = taskStatus(t, today);
                    const mine = canCheckTask(viewer, t);
                    const stepped = !!t.steps?.length;
                    const assignable = !stepped && canAssign(viewer);
                    const text = (
                      <span className="grid gap-0.5">
                        <span className={cn("font-medium", t.doneAt && "text-muted-foreground line-through")}>{t.title}</span>
                        {t.detail ? <span className="text-sm text-muted-foreground">{t.detail}</span> : null}
                        <span className="text-sm text-muted-foreground">
                          {stepped ? "Shared by " + [...new Set(t.steps!.map((s) => OWNER_LABELS[s.owner]))].join(", ") : OWNER_LABELS[t.owner] + (mine ? "" : " (View Only)")} · Due{" "}
                          {formatDay(t.dueDate)}
                        </span>
                        {stepped || assignable ? null : <AssigneeText hire={hire} name={t.assignee} />}
                        <CompletedNote hire={hire} item={t} />
                      </span>
                    );
                    return (
                      <li key={t.id} className={cn("grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start", t.doneAt && "bg-surface")}>
                        {stepped ? (
                          // Checked off step by step below, so the task itself has no checkbox.
                          <div className="flex min-h-11 items-start gap-3">
                            <ListChecks aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted-foreground" />
                            {text}
                          </div>
                        ) : (
                          <label className={cn("flex min-h-11 items-start gap-3", mine ? "cursor-pointer" : "cursor-not-allowed")}>
                            <input
                              type="checkbox"
                              className="mt-1 size-5 shrink-0 accent-[var(--insight)]"
                              checked={!!t.doneAt}
                              disabled={!mine}
                              onChange={() => {
                                const r = toggleTask(hire.id, t.id);
                                if (r) announce(r.done ? `${r.title}: done` : `${r.title}: not done`);
                              }}
                            />
                            {text}
                          </label>
                        )}
                        <div className="flex flex-wrap gap-2 pl-8 sm:justify-end sm:pl-0">
                          {status === "later" ? null : <DuePill status={status} dueDate={t.dueDate} today={today} />}
                          {t.compliance ? <CompliancePill /> : null}
                        </div>
                        {t.rule ? (
                          // Outside the label, so the source link isn't part of the checkbox's click target.
                          <div className="pl-8 sm:col-span-2">
                            <RuleNote task={t} />
                          </div>
                        ) : null}
                        {assignable ? (
                          <div className="pl-8 sm:col-span-2 sm:max-w-sm">
                            <AssigneeSelect
                              hire={hire}
                              owner={t.owner}
                              value={t.assignee}
                              itemTitle={t.title}
                              onChange={(name) => {
                                assignTask(hire.id, t.id, name);
                                announce(name ? `${t.title} assigned to ${name}` : `${t.title} unassigned`);
                              }}
                            />
                          </div>
                        ) : null}
                        {stepped ? (
                          <div className="pl-8 sm:col-span-2">
                            <TaskSteps hire={hire} task={t} />
                          </div>
                        ) : null}
                        {t.key === "welcome" && !t.doneAt ? (
                          <div className="pl-8 sm:col-span-2">
                            <WelcomeEmailButton hire={hire} task={t} />
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

function earliestOverdue(hire: Hire, today: string): string {
  return hire.tasks
    .filter((t) => taskStatus(t, today) === "overdue")
    .map((t) => t.dueDate)
    .sort()[0];
}

function NewHireForm({ onDone }: { onDone: (id: string | null) => void }) {
  const { addHire, today } = useTeam();
  const { announce } = useC3();
  const [values, setValues] = useState({ name: "", role: "", department: "", manager: "", email: "", workerType: "employee" as WorkerType, workState: "OH" as WorkState, startDate: addDays(today, 14), endDate: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<typeof values>) => setValues((v) => ({ ...v, ...patch }));

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!values.name.trim()) next.name = "Enter the new hire's name.";
    if (!values.role.trim()) next.role = "Enter the role.";
    if (!values.department.trim()) next.department = "Enter the department.";
    if (!values.manager.trim()) next.manager = "Enter the manager's name.";
    if (values.email.trim() && !isEmail(values.email)) next.email = "Enter an email address, like name@example.com, or leave it empty.";
    if (!values.startDate) next.startDate = "Choose a start date.";
    if (values.workerType === "contractor" && values.endDate && values.endDate <= values.startDate) next.endDate = "The contract should end after it starts.";
    setErrors(next);
    const firstError = Object.keys(next)[0];
    if (firstError) {
      // Fields are named after their keys, so focus lands on the first one with an error.
      (e.currentTarget.elements.namedItem(firstError) as HTMLElement | null)?.focus();
      return;
    }
    const created = addHire({
      name: values.name.trim(),
      role: values.role.trim(),
      department: values.department.trim(),
      manager: values.manager.trim(),
      email: values.email.trim() || undefined,
      workerType: values.workerType,
      startDate: values.startDate,
      workState: values.workState,
      endDate: values.workerType === "contractor" && values.endDate ? values.endDate : undefined,
    });
    announce(`Added ${created.name} with ${created.tasks.length} checklist tasks`);
    onDone(created.id);
  };

  return (
    <SectionCard id="new-hire" title="Add a new hire" description="The checklist and its deadlines are created from the worker type and start date.">
      <form onSubmit={submit} noValidate className="grid gap-5">
        <div className="field-grid grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Field label="Name" required error={errors.name}>
            {(p) => <TextInput {...p} name="name" value={values.name} onChange={(e) => set({ name: e.target.value })} autoComplete="off" />}
          </Field>
          <Field label="Role" required error={errors.role}>
            {(p) => <TextInput {...p} name="role" value={values.role} onChange={(e) => set({ role: e.target.value })} />}
          </Field>
          <Field label="Department" required error={errors.department}>
            {(p) => <TextInput {...p} name="department" value={values.department} onChange={(e) => set({ department: e.target.value })} />}
          </Field>
          <Field label="Manager" required error={errors.manager}>
            {(p) => <TextInput {...p} name="manager" value={values.manager} onChange={(e) => set({ manager: e.target.value })} />}
          </Field>
          <Field label="Personal Email" hint="For the welcome email. Use a made-up address in this demo." error={errors.email}>
            {(p) => <TextInput {...p} name="email" type="email" autoComplete="off" value={values.email} onChange={(e) => set({ email: e.target.value })} />}
          </Field>
          <Field label="Worker Type" hint={`${templateFor(values.workerType, values.workState).length} checklist tasks`}>
            {(p) => (
              <NativeSelect {...p} value={values.workerType} onChange={(e) => set({ workerType: e.target.value as WorkerType })}>
                {WORKER_TYPES.map((w) => (
                  <option key={w} value={w}>
                    {w === "employee" ? "Employee (W-2)" : "Contractor (1099)"}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <WorkStateField value={values.workState} onChange={(workState) => set({ workState })} />
          <Field label="Start Date" required error={errors.startDate}>
            {(p) => <TextInput {...p} name="startDate" type="date" value={values.startDate} onChange={(e) => set({ startDate: e.target.value })} />}
          </Field>
          {values.workerType === "contractor" ? (
            <Field label="Contract End Date" error={errors.endDate}>
              {(p) => <TextInput {...p} name="endDate" type="date" value={values.endDate} onChange={(e) => set({ endDate: e.target.value })} />}
            </Field>
          ) : null}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="lg" onClick={() => onDone(null)}>
            Cancel
          </Button>
          <Button type="submit" size="lg">
            Add New Hire
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
