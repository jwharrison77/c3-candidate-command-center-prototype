"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/c3/field";
import {
  EVENT_TYPE_LABELS,
  defaultBallForEvent,
  defaultNextMoveForStage,
  localInputToIsoWithOffset,
  toDateTimeInputValue,
} from "@/lib/derive";
import {
  BALL_IN_COURT,
  CLOSED_REASONS,
  EVENT_TYPES,
  NEXT_MOVE_LABELS,
  INTERVIEW_FORMATS,
  SOURCES,
  STAGE_GROUPS,
  STAGE_IDS,
  WORK_MODES,
  type BallInCourt,
  type ClosedReason,
  type EventType,
  type InterviewFormat,
  type Opportunity,
  type Source,
  type WorkMode,
} from "@/lib/schema";
import { useActions, useDoc } from "@/lib/store/context";

const GROUP_LABELS = { prospecting: "Prospecting", active: "Active", placed: "Placed", closed: "Closed" };

export const CHANNELS = ["Email", "Phone", "LinkedIn", "ATS", "Video", "In person", "Text", "Website", "Other"];

/** Stage <option>s grouped by stage group; hidden stages are left out. */
export function StageOptions() {
  const doc = useDoc();
  if (!doc) return null;
  return (
    <>
      {STAGE_GROUPS.map((g) => (
        <optgroup key={g} label={GROUP_LABELS[g]}>
          {doc.workspace.stageConfig.stages
            .filter((s) => s.group === g && !s.hidden)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </optgroup>
      ))}
    </>
  );
}

function FormActions({ submitLabel, onCancel }: { submitLabel: string; onCancel?: () => void }) {
  return (
    <div className="flex flex-wrap justify-end gap-2 pt-2">
      {onCancel ? (
        <Button type="button" variant="outline" size="lg" onClick={onCancel}>
          Cancel
        </Button>
      ) : null}
      <Button type="submit" size="lg">
        {submitLabel}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// New opportunity
// ---------------------------------------------------------------------------

export function NewOpportunityForm({
  onDone,
  onCancel,
  defaultStageId = STAGE_IDS.applied,
}: {
  onDone: (opp: Opportunity) => void;
  onCancel?: () => void;
  defaultStageId?: string;
}) {
  const { guard } = useActions();
  const doc = useDoc();
  const [company, setCompany] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [stageId, setStageId] = useState(defaultStageId);
  const [closedReason, setClosedReason] = useState<ClosedReason | "">("");
  const [source, setSource] = useState<Source>("LinkedIn");
  const [jobUrl, setJobUrl] = useState("");
  const [location, setLocation] = useState("");
  const [workMode, setWorkMode] = useState<WorkMode | "">("");
  // Default Next Move follows the stage until the person picks one.
  const [chosenBall, setBall] = useState<BallInCourt | null>(null);
  const ballInCourt = chosenBall ?? defaultNextMoveForStage(doc, stageId);
  const [nextAction, setNextAction] = useState("");
  const [nextActionDue, setNextActionDue] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!company.trim()) next.company = "Enter the company name.";
    if (!roleTitle.trim()) next.roleTitle = "Enter the role title.";
    if (stageId === STAGE_IDS.closed && !closedReason) next.closedReason = "Choose why it's closed.";
    setErrors(next);
    if (Object.keys(next).length) {
      const first = Object.keys(next)[0];
      document.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
      return;
    }
    const opp = guard(
      (r) =>
        r.createOpportunity({
          company: company.trim(),
          roleTitle: roleTitle.trim(),
          stageId,
          closedReason: stageId === STAGE_IDS.closed ? (closedReason as ClosedReason) : undefined,
          source,
          jobUrl: jobUrl.trim() || undefined,
          location: location.trim() || undefined,
          workMode: workMode || undefined,
          ballInCourt,
          nextAction: nextAction.trim() || undefined,
          nextActionDue: nextActionDue || undefined,
        }),
      (o) => `Saved ${o.company}`,
    );
    if (opp) onDone(opp);
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3" aria-label="New Opportunity">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company" required error={errors.company}>
          {(p) => (
            <TextInput {...p} data-field="company" autoFocus autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
          )}
        </Field>
        <Field label="Role Title" required error={errors.roleTitle}>
          {(p) => (
            <TextInput {...p} data-field="roleTitle" autoComplete="off" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} />
          )}
        </Field>
        <Field label="Stage">
          {(p) => (
            <NativeSelect {...p} value={stageId} onChange={(e) => setStageId(e.target.value)}>
              <StageOptions />
            </NativeSelect>
          )}
        </Field>
        {stageId === STAGE_IDS.closed ? (
          <Field label="Closed Reason" required error={errors.closedReason}>
            {(p) => (
              <NativeSelect {...p} data-field="closedReason" value={closedReason} onChange={(e) => setClosedReason(e.target.value as ClosedReason)}>
                <option value="">Choose a Reason</option>
                {CLOSED_REASONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}
        <Field label="Source">
          {(p) => (
            <NativeSelect {...p} value={source} onChange={(e) => setSource(e.target.value as Source)}>
              {SOURCES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      <details className="rounded-md border p-3 [&_summary]:cursor-pointer">
        <summary className="text-sm font-medium">More details (optional)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Next Move">
            {(p) => (
              <NativeSelect {...p} value={ballInCourt} onChange={(e) => setBall(e.target.value as BallInCourt)}>
                {BALL_IN_COURT.map((v) => (
                  <option key={v} value={v}>
                    {NEXT_MOVE_LABELS[v]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Work Mode">
            {(p) => (
              <NativeSelect {...p} value={workMode} onChange={(e) => setWorkMode(e.target.value as WorkMode | "")}>
                <option value="">Not set</option>
                {WORK_MODES.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Location">
            {(p) => <TextInput {...p} value={location} onChange={(e) => setLocation(e.target.value)} />}
          </Field>
          <Field label="Job URL">
            {(p) => <TextInput {...p} type="url" inputMode="url" value={jobUrl} onChange={(e) => setJobUrl(e.target.value)} />}
          </Field>
          <Field label="Next Action">
            {(p) => <TextInput {...p} value={nextAction} onChange={(e) => setNextAction(e.target.value)} />}
          </Field>
          <Field label="Next Action Due">
            {(p) => <TextInput {...p} type="date" value={nextActionDue} onChange={(e) => setNextActionDue(e.target.value)} />}
          </Field>
        </div>
      </details>
      <FormActions submitLabel="Add Opportunity" onCancel={onCancel} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Log event
// ---------------------------------------------------------------------------

export function EventForm({
  opportunity,
  onDone,
  onCancel,
}: {
  opportunity: Opportunity;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { guard } = useActions();
  const [type, setType] = useState<EventType>("email");
  const [date, setDate] = useState(() => toDateTimeInputValue(new Date()));
  const [channel, setChannel] = useState("Email");
  const [summary, setSummary] = useState("");
  const [ball, setBall] = useState<BallInCourt | "">(defaultBallForEvent("email") ?? "");
  const [ballTouched, setBallTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const changeType = (t: EventType) => {
    setType(t);
    if (!ballTouched) setBall(defaultBallForEvent(t) ?? "");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!date || Number.isNaN(Date.parse(date))) next.date = "Enter when this happened.";
    setErrors(next);
    if (Object.keys(next).length) {
      document.querySelector<HTMLElement>(`[data-field="date"]`)?.focus();
      return;
    }
    const ok = guard(
      (r) =>
        r.addEvent({
          opportunityId: opportunity.id,
          type,
          channel,
          date: localInputToIsoWithOffset(date),
          summary: summary.trim(),
          setBallInCourt: ball || undefined,
        }),
      () => `Logged ${EVENT_TYPE_LABELS[type].toLowerCase()} for ${opportunity.company}`,
    );
    if (ok) onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3" aria-label={`Log event for ${opportunity.company}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Event Type" required>
          {(p) => (
            <NativeSelect {...p} autoFocus value={type} onChange={(e) => changeType(e.target.value as EventType)}>
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EVENT_TYPE_LABELS[t]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="When" required error={errors.date}>
          {(p) => (
            <TextInput {...p} data-field="date" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
          )}
        </Field>
        <Field label="Summary" className="sm:col-span-2">
          {(p) => <TextArea {...p} value={summary} onChange={(e) => setSummary(e.target.value)} />}
        </Field>
        <Field label="Channel">
          {(p) => (
            <NativeSelect {...p} value={channel} onChange={(e) => setChannel(e.target.value)}>
              {CHANNELS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Next Move After This" hint="Set automatically from the event type. Change it if needed.">
          {(p) => (
            <NativeSelect
              {...p}
              value={ball}
              onChange={(e) => {
                setBallTouched(true);
                setBall(e.target.value as BallInCourt | "");
              }}
            >
              <option value="">No change</option>
              {BALL_IN_COURT.map((v) => (
                <option key={v} value={v}>
                  {NEXT_MOVE_LABELS[v]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      <FormActions submitLabel="Log Event" onCancel={onCancel} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Schedule interview
// ---------------------------------------------------------------------------

export function InterviewForm({
  opportunity,
  onDone,
  onCancel,
}: {
  opportunity: Opportunity;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { guard } = useActions();
  const nextRound = opportunity.interviewRounds.find((r) => r.status === "upcoming");
  const [start, setStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    return toDateTimeInputValue(d);
  });
  const [duration, setDuration] = useState("45");
  const [format, setFormat] = useState<InterviewFormat>("Zoom");
  const [roundId, setRoundId] = useState(nextRound?.id ?? "");
  const [interviewers, setInterviewers] = useState("");
  const [prepNotes, setPrepNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!start || Number.isNaN(Date.parse(start))) next.start = "Enter the date and start time.";
    const mins = Number(duration);
    if (!Number.isInteger(mins) || mins <= 0) next.duration = "Enter the length in whole minutes, like 45.";
    setErrors(next);
    if (Object.keys(next).length) {
      document.querySelector<HTMLElement>(`[data-field="${Object.keys(next)[0]}"]`)?.focus();
      return;
    }
    const ok = guard(
      (r) =>
        r.scheduleInterview({
          opportunityId: opportunity.id,
          roundId: roundId || undefined,
          start: localInputToIsoWithOffset(start),
          durationMinutes: mins,
          format,
          interviewers: interviewers
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          prepNotes: prepNotes.trim() || undefined,
        }),
      () => `Interview scheduled with ${opportunity.company}`,
    );
    if (ok) onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3" aria-label={`Schedule interview with ${opportunity.company}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Start" required error={errors.start} hint={`Your time zone: ${zone}`}>
          {(p) => (
            <TextInput {...p} data-field="start" autoFocus type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          )}
        </Field>
        <Field label="Format" required>
          {(p) => (
            <NativeSelect {...p} value={format} onChange={(e) => setFormat(e.target.value as InterviewFormat)}>
              {INTERVIEW_FORMATS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Length in Minutes" error={errors.duration}>
          {(p) => (
            <TextInput {...p} data-field="duration" type="number" min={5} step={5} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />
          )}
        </Field>
        <Field label="Round">
          {(p) => (
            <NativeSelect {...p} value={roundId} onChange={(e) => setRoundId(e.target.value)}>
              <option value="">Not linked to a round</option>
              {opportunity.interviewRounds.map((r, i) => (
                <option key={r.id} value={r.id}>
                  Round {i + 1}: {r.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Interviewers" hint="Separate names with commas." className="sm:col-span-2">
          {(p) => <TextInput {...p} value={interviewers} onChange={(e) => setInterviewers(e.target.value)} />}
        </Field>
        <Field label="Prep Notes" className="sm:col-span-2">
          {(p) => <TextArea {...p} value={prepNotes} onChange={(e) => setPrepNotes(e.target.value)} />}
        </Field>
      </div>
      <FormActions submitLabel="Schedule Interview" onCancel={onCancel} />
    </form>
  );
}
