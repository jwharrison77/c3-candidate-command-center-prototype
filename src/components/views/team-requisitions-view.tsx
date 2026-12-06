"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect, TextInput } from "@/components/c3/field";
import { SectionCard, WorkStateField } from "@/components/team/parts";
import { ReqCard } from "@/components/team/req-card";
import { useC3 } from "@/lib/store/context";
import { allRequisitions, type ReqSummary } from "@/lib/team/derive";
import { addDays } from "@/lib/team/onboarding";
import { PRIORITY_LABELS } from "@/lib/team/pipeline";
import { PRIORITIES, WORKER_TYPES, type Priority, type WorkerType } from "@/lib/team/schema";
import { canManagePipeline } from "@/lib/team/roles";
import type { WorkState } from "@/lib/team/state-rules";
import { useTeam } from "@/lib/team/store";
import { cn } from "@/lib/utils";

type Filter = "all" | "open" | "at-risk" | "on-hold" | "filled";
const FILTERS: Record<Filter, string> = {
  all: "All",
  open: "Open",
  "at-risk": "At Risk or Late",
  "on-hold": "On Hold",
  filled: "Filled",
};

const matches = (s: ReqSummary, f: Filter) =>
  f === "all" ? true : f === "open" ? s.req.status === "open" : f === "at-risk" ? s.health === "at-risk" || s.health === "overdue" : s.req.status === f;

export function TeamRequisitionsView() {
  const { doc, today, viewer } = useTeam();
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  if (!doc)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading the Hiring Team demo…
      </p>
    );

  const all = allRequisitions(doc, today);
  const shown = all.filter((s) => matches(s, filter));

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">Requisitions</h1>
          <p className="text-muted-foreground">
            {viewer.role === "hr-admin"
              ? "Every approved role, most at risk first. Open one to work its candidate pipeline."
              : viewer.role === "recruiter"
                ? "The roles you're recruiting for, most at risk first. Open one to work its candidate pipeline."
                : "Your open roles, most at risk first. Open one to see where each candidate stands."}
          </p>
        </div>
        {canManagePipeline(viewer) ? (
          <Button size="lg" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            <Plus aria-hidden="true" />
            New Requisition
          </Button>
        ) : null}
      </div>

      {adding && canManagePipeline(viewer) ? <NewRequisitionForm onCancel={() => setAdding(false)} /> : null}

      <div role="group" aria-label="Show" className="inline-flex w-fit flex-wrap rounded-lg bg-muted p-1">
        {(Object.keys(FILTERS) as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "min-h-11 rounded-md px-3 text-sm font-medium",
              filter === f ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {FILTERS[f]} <span className="tabular">({all.filter((s) => matches(s, f)).length})</span>
          </button>
        ))}
      </div>

      {shown.length ? (
        <ul className="grid gap-3 md:grid-cols-2" aria-label="Requisitions">
          {shown.map((s) => (
            <ReqCard key={s.req.id} summary={s} headingLevel={2} />
          ))}
        </ul>
      ) : (
        <div className="grid gap-1 rounded-lg border border-dashed bg-card p-4">
          <p className="font-medium">{all.length ? "No requisitions match this filter" : "No requisitions yet"}</p>
          <p className="text-muted-foreground">
            {all.length
              ? "Choose All to see every requisition."
              : canManagePipeline(viewer)
                ? "Use New Requisition to open a role."
                : "Requisitions appear here once HR or a recruiter opens a role for you."}
          </p>
        </div>
      )}
    </div>
  );
}

function NewRequisitionForm({ onCancel }: { onCancel: () => void }) {
  const { addRequisition, today } = useTeam();
  const { announce } = useC3();
  const router = useRouter();
  const [values, setValues] = useState({
    title: "",
    department: "",
    hiringManager: "",
    recruiter: "",
    location: "",
    workState: "OH" as WorkState,
    workerType: "employee" as WorkerType,
    headcount: "1",
    priority: "normal" as Priority,
    targetStartDate: addDays(today, 45),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<typeof values>) => setValues((v) => ({ ...v, ...patch }));

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const headcount = Number(values.headcount);
    if (!values.title.trim()) next.title = "Enter the job title.";
    if (!values.department.trim()) next.department = "Enter the department.";
    if (!values.hiringManager.trim()) next.hiringManager = "Enter the hiring manager's name.";
    if (!values.recruiter.trim()) next.recruiter = "Enter the recruiter's name.";
    if (!values.location.trim()) next.location = "Enter a location, like Remote, US.";
    if (!Number.isInteger(headcount) || headcount < 1 || headcount > 50) next.headcount = "Enter a whole number from 1 to 50.";
    if (!values.targetStartDate) next.targetStartDate = "Choose a target start date.";
    else if (values.targetStartDate < today) next.targetStartDate = "Choose a target start date from today on.";
    setErrors(next);
    const firstError = Object.keys(next)[0];
    if (firstError) {
      (e.currentTarget.elements.namedItem(firstError) as HTMLElement | null)?.focus();
      return;
    }
    const created = addRequisition({
      title: values.title.trim(),
      department: values.department.trim(),
      hiringManager: values.hiringManager.trim(),
      recruiter: values.recruiter.trim(),
      location: values.location.trim(),
      workState: values.workState,
      workerType: values.workerType,
      headcount,
      priority: values.priority,
      targetStartDate: values.targetStartDate,
    });
    if (!created) return;
    announce(`${created.title} requisition opened`);
    router.push(`/team/requisition/?id=${created.id}`);
  };

  return (
    <SectionCard id="new-req" title="Open a requisition" description="An approved role to hire for. Add candidates to its pipeline once it's open.">
      <form onSubmit={submit} noValidate className="grid gap-5">
        <div className="field-grid grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Field label="Job Title" required error={errors.title}>
            {(p) => <TextInput {...p} name="title" value={values.title} onChange={(e) => set({ title: e.target.value })} autoComplete="off" />}
          </Field>
          <Field label="Department" required error={errors.department}>
            {(p) => <TextInput {...p} name="department" value={values.department} onChange={(e) => set({ department: e.target.value })} />}
          </Field>
          <Field label="Hiring Manager" required error={errors.hiringManager}>
            {(p) => (
              <TextInput {...p} name="hiringManager" value={values.hiringManager} onChange={(e) => set({ hiringManager: e.target.value })} autoComplete="off" />
            )}
          </Field>
          <Field label="Recruiter" required error={errors.recruiter}>
            {(p) => <TextInput {...p} name="recruiter" value={values.recruiter} onChange={(e) => set({ recruiter: e.target.value })} autoComplete="off" />}
          </Field>
          <Field label="Location" required error={errors.location}>
            {(p) => <TextInput {...p} name="location" value={values.location} onChange={(e) => set({ location: e.target.value })} placeholder="Remote, US" />}
          </Field>
          <WorkStateField value={values.workState} onChange={(workState) => set({ workState })} />
          <Field label="Worker Type" hint="Sets which onboarding checklist each hire gets">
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
          <Field label="Openings" required error={errors.headcount}>
            {(p) => (
              <TextInput
                {...p}
                name="headcount"
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                value={values.headcount}
                onChange={(e) => set({ headcount: e.target.value })}
              />
            )}
          </Field>
          <Field label="Priority">
            {(p) => (
              <NativeSelect {...p} value={values.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
                {PRIORITIES.map((pr) => (
                  <option key={pr} value={pr}>
                    {PRIORITY_LABELS[pr]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Target Start Date" required error={errors.targetStartDate}>
            {(p) => (
              <TextInput {...p} name="targetStartDate" type="date" value={values.targetStartDate} onChange={(e) => set({ targetStartDate: e.target.value })} />
            )}
          </Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="lg" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" size="lg">
            Open Requisition
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
