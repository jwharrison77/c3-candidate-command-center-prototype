import { z } from "zod";
import { EVENT_TYPE_LABELS, findStage, formatDate, formatDateTimeWithZone, nextMoveAfterMove, parseDue } from "@/lib/derive";
import {
  BALL_IN_COURT,
  benefitsExplanationSchema,
  CLOSED_REASONS,
  EVENT_TYPES,
  INTERVIEW_FORMATS,
  NEXT_MOVE_LABELS,
  SOURCES,
  STAGE_IDS,
  WORK_MODES,
  type BallInCourt,
  type C3Document,
} from "@/lib/schema";
import type { Repository } from "@/lib/store/repository";
import { oppLabel } from "@/lib/ai/minimize";

/**
 * Proposed changes. The model never writes: a write tool call becomes a
 * change here, shown on an approval card, and only Apply runs it, through the
 * repository, as one batch. Names stay neutral ("opportunity", "stage") so
 * agency mode can add candidate and requisition ids later.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-10");
const dateTime = z.iso.datetime({ offset: true, message: "Use an ISO date and time with a timezone offset, like 2026-12-10T14:00:00-05:00" });
const id = z.string().min(1);

export const WRITE_INPUTS = {
  move_stage: z.object({
    opportunityId: id,
    stageId: id,
    closedReason: z.enum(CLOSED_REASONS).optional(),
  }),
  log_event: z.object({
    opportunityId: id,
    type: z.enum(EVENT_TYPES),
    summary: z.string().trim().min(1),
    date: dateTime.optional(),
    channel: z.string().optional(),
    ballInCourt: z.enum(BALL_IN_COURT).optional(),
  }),
  schedule_interview: z.object({
    opportunityId: id,
    start: dateTime,
    durationMinutes: z.number().int().positive().max(600).default(45),
    format: z.enum(INTERVIEW_FORMATS),
    interviewers: z.array(z.string().trim().min(1)).default([]),
    roundName: z.string().optional(),
  }),
  set_next_action: z.object({
    opportunityId: id,
    nextAction: z.string().trim().min(1),
    due: day.optional(),
  }),
  set_ball_in_court: z.object({
    opportunityId: id,
    ballInCourt: z.enum(BALL_IN_COURT),
  }),
  toggle_on_hold: z.object({
    opportunityId: id,
    onHold: z.boolean(),
    resumeDate: day.optional(),
  }),
  create_opportunity: z.object({
    company: z.string().trim().min(1),
    roleTitle: z.string().trim().min(1),
    stageId: id.optional(),
    source: z.enum(SOURCES).optional(),
    location: z.string().optional(),
    workMode: z.enum(WORK_MODES).optional(),
    jobUrl: z.string().optional(),
  }),
  /** Offered by the prep brief and the audit, not to the model. */
  save_prep_notes: z.object({
    interviewId: id,
    prepNotes: z.string().trim().min(1),
  }),
  /** Offered by the audit, not to the model. */
  set_resume: z.object({
    opportunityId: id,
    resumeVersionId: id,
  }),
  /** Offered by the benefits explainer, not to the model. */
  save_benefits: z.object({
    opportunityId: id,
    explanation: benefitsExplanationSchema.omit({ savedAt: true }),
  }),
} as const;

export type OpKind = keyof typeof WRITE_INPUTS;
export type OpInput<K extends OpKind> = z.output<(typeof WRITE_INPUTS)[K]>;
export type Op = { [K in OpKind]: { kind: K } & OpInput<K> }[OpKind];

/** Write tools the model may call. The other kinds are offered by the app itself. */
export const MODEL_WRITE_TOOLS = [
  "move_stage",
  "log_event",
  "schedule_interview",
  "set_next_action",
  "set_ball_in_court",
  "toggle_on_hold",
  "create_opportunity",
] as const satisfies readonly OpKind[];

export function isWriteTool(name: string): name is (typeof MODEL_WRITE_TOOLS)[number] {
  return (MODEL_WRITE_TOOLS as readonly string[]).includes(name);
}

/** Validate a write tool call into an op, checking that every id it names exists. */
export function parseOp(doc: C3Document, kind: OpKind, input: unknown): { ok: true; op: Op } | { ok: false; error: string } {
  const parsed = WRITE_INPUTS[kind].safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `Invalid ${kind} input${issue?.path.length ? ` at ${issue.path.join(".")}` : ""}: ${issue?.message ?? "unknown problem"}` };
  }
  const op = { kind, ...parsed.data } as Op;
  const problem = checkRefs(doc, op);
  return problem ? { ok: false, error: problem } : { ok: true, op };
}

function checkRefs(doc: C3Document, op: Op): string | null {
  if ("opportunityId" in op && !doc.opportunities.some((o) => o.id === op.opportunityId)) {
    return `No opportunity has id ${op.opportunityId}. Use search_opportunities to find the right id.`;
  }
  if ((op.kind === "move_stage" || op.kind === "create_opportunity") && op.stageId && !findStage(doc, op.stageId)) {
    return `No stage has id ${op.stageId}. Stage ids: ${doc.workspace.stageConfig.stages.map((s) => `${s.id} (${s.name})`).join(", ")}.`;
  }
  if (op.kind === "save_prep_notes" && !doc.interviews.some((i) => i.id === op.interviewId)) return "That interview no longer exists.";
  if (op.kind === "set_resume" && !doc.resumeVersions.some((r) => r.id === op.resumeVersionId)) return "That resume version no longer exists.";
  return null;
}

// ---------------------------------------------------------------------------
// Describing a change: before and after, in words
// ---------------------------------------------------------------------------

export interface FieldChange {
  field: string;
  before: string;
  after: string;
}

export interface ChangeDescription {
  /** What the change applies to, e.g. "Acme Corp, Product Manager". */
  target: string;
  title: string;
  changes: FieldChange[];
}

const NONE = "None";
const ballText = (b: string) => NEXT_MOVE_LABELS[b as BallInCourt] ?? b;
const dueText = (d?: string) => (d ? formatDate(parseDue(d)) : NONE);
const clip = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function describeOp(doc: C3Document, op: Op): ChangeDescription {
  const opp = "opportunityId" in op ? doc.opportunities.find((o) => o.id === op.opportunityId) : undefined;
  const target = opp ? oppLabel(opp) : "";
  const stageName = (sid: string) => findStage(doc, sid)?.name ?? sid;
  switch (op.kind) {
    case "move_stage": {
      const changes: FieldChange[] = [{ field: "Stage", before: opp ? stageName(opp.stageId) : NONE, after: stageName(op.stageId) }];
      if (op.stageId === STAGE_IDS.closed) changes.push({ field: "Closed Reason", before: opp?.closedReason ?? NONE, after: op.closedReason ?? "Choose a reason" });
      const to = findStage(doc, op.stageId);
      if (opp && to) {
        const next = nextMoveAfterMove(opp.ballInCourt, findStage(doc, opp.stageId), to);
        if (next !== opp.ballInCourt) changes.push({ field: "Next Move", before: ballText(opp.ballInCourt), after: ballText(next) });
      }
      return { target, title: "Move to another stage", changes };
    }
    case "log_event": {
      const when = op.date ? formatDateTimeWithZone(new Date(op.date)) : "now";
      const changes: FieldChange[] = [{ field: "New Activity", before: NONE, after: `${EVENT_TYPE_LABELS[op.type]}, ${when}: ${clip(op.summary)}` }];
      if (op.ballInCourt && opp && op.ballInCourt !== opp.ballInCourt) changes.push({ field: "Next Move", before: ballText(opp.ballInCourt), after: ballText(op.ballInCourt) });
      return { target, title: "Log activity", changes };
    }
    case "schedule_interview": {
      const round = op.roundName ? `, ${op.roundName} round` : "";
      const who = op.interviewers.length ? `, with ${op.interviewers.join(", ")}` : "";
      return {
        target,
        title: "Schedule an interview",
        changes: [{ field: "New Interview", before: NONE, after: `${op.format}, ${formatDateTimeWithZone(new Date(op.start))}, ${op.durationMinutes} minutes${round}${who}` }],
      };
    }
    case "set_next_action":
      return {
        target,
        title: "Set the next action",
        changes: [
          { field: "Next Action", before: opp?.nextAction ?? NONE, after: op.nextAction },
          { field: "Due", before: dueText(opp?.nextActionDue), after: dueText(op.due) },
        ],
      };
    case "set_ball_in_court":
      return { target, title: "Change whose move it is", changes: [{ field: "Next Move", before: opp ? ballText(opp.ballInCourt) : NONE, after: ballText(op.ballInCourt) }] };
    case "toggle_on_hold": {
      const changes: FieldChange[] = [{ field: "On Hold", before: opp?.onHold ? "Yes" : "No", after: op.onHold ? "Yes" : "No" }];
      if (op.onHold) changes.push({ field: "Resume On", before: dueText(opp?.onHoldResumeDate), after: dueText(op.resumeDate) });
      return { target, title: op.onHold ? "Put on hold" : "Take off hold", changes };
    }
    case "create_opportunity":
      return {
        target: oppLabel(op),
        title: "Add a new opportunity",
        changes: [{ field: "New Opportunity", before: NONE, after: `${op.company}, ${op.roleTitle}, in ${stageName(op.stageId ?? STAGE_IDS.applied)}` }],
      };
    case "save_prep_notes": {
      const iv = doc.interviews.find((i) => i.id === op.interviewId);
      const o = iv ? doc.opportunities.find((x) => x.id === iv.opportunityId) : undefined;
      return {
        target: o ? `${oppLabel(o)}, interview ${iv ? formatDateTimeWithZone(new Date(iv.start)) : ""}` : "Interview",
        title: "Save prep notes",
        changes: [{ field: "Prep Notes", before: iv?.prepNotes ? clip(iv.prepNotes) : NONE, after: clip(op.prepNotes) }],
      };
    }
    case "set_resume": {
      const name = (rid?: string) => doc.resumeVersions.find((r) => r.id === rid)?.name ?? NONE;
      return { target, title: "Tag the resume you sent", changes: [{ field: "Resume Version", before: name(opp?.resumeVersionId), after: name(op.resumeVersionId) }] };
    }
    case "save_benefits": {
      const e = op.explanation;
      const plans = e.plans.map((p) => p.name).join(", ") || "no plans";
      const saved = opp?.benefits;
      return {
        target,
        title: "Save the benefits explanation",
        changes: [
          {
            field: "Benefits Explanation",
            before: saved ? `Saved ${saved.savedAt ? formatDate(new Date(saved.savedAt)) : ""}: ${saved.plans.map((p) => p.name).join(", ")}`.trim() : NONE,
            after: `${plans}; ${e.questionsForHr.length} questions for HR`,
          },
        ],
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Editing a change before applying it
// ---------------------------------------------------------------------------

export type EditFieldType = "text" | "textarea" | "date" | "datetime" | "select" | "number" | "checkbox";

export interface EditField {
  key: string;
  label: string;
  type: EditFieldType;
  options?: { value: string; label: string }[];
  optional?: boolean;
}

const opt = (values: readonly string[], label: (v: string) => string = (v) => v) => values.map((v) => ({ value: v, label: label(v) }));

export function editFields(doc: C3Document, op: Op): EditField[] {
  const stages = doc.workspace.stageConfig.stages.map((s) => ({ value: s.id, label: s.name }));
  switch (op.kind) {
    case "move_stage":
      return [
        { key: "stageId", label: "Stage", type: "select", options: stages },
        ...(op.stageId === STAGE_IDS.closed ? [{ key: "closedReason", label: "Closed Reason", type: "select" as const, options: opt(CLOSED_REASONS) }] : []),
      ];
    case "log_event":
      return [
        { key: "type", label: "Activity Type", type: "select", options: opt(EVENT_TYPES, (t) => EVENT_TYPE_LABELS[t as keyof typeof EVENT_TYPE_LABELS]) },
        { key: "summary", label: "Summary", type: "textarea" },
        { key: "date", label: "Date and Time", type: "datetime", optional: true },
      ];
    case "schedule_interview":
      return [
        { key: "start", label: "Start", type: "datetime" },
        { key: "format", label: "Format", type: "select", options: opt(INTERVIEW_FORMATS) },
        { key: "durationMinutes", label: "Length in Minutes", type: "number" },
      ];
    case "set_next_action":
      return [
        { key: "nextAction", label: "Next Action", type: "text" },
        { key: "due", label: "Due", type: "date", optional: true },
      ];
    case "set_ball_in_court":
      return [{ key: "ballInCourt", label: "Next Move", type: "select", options: opt(BALL_IN_COURT, ballText) }];
    case "toggle_on_hold":
      return [
        { key: "onHold", label: "On Hold", type: "checkbox" },
        { key: "resumeDate", label: "Resume On", type: "date", optional: true },
      ];
    case "create_opportunity":
      return [
        { key: "company", label: "Company", type: "text" },
        { key: "roleTitle", label: "Role", type: "text" },
        { key: "stageId", label: "Stage", type: "select", options: stages },
      ];
    case "save_prep_notes":
      return [{ key: "prepNotes", label: "Prep Notes", type: "textarea" }];
    case "set_resume":
      return [{ key: "resumeVersionId", label: "Resume Version", type: "select", options: doc.resumeVersions.map((r) => ({ value: r.id, label: r.name })) }];
    case "save_benefits":
      return [];
  }
}

// ---------------------------------------------------------------------------
// Applying (only ever called from an Apply click)
// ---------------------------------------------------------------------------

function applyOne(r: Repository, doc: C3Document, op: Op) {
  switch (op.kind) {
    case "move_stage":
      r.moveOpportunity(op.opportunityId, op.stageId, op.closedReason);
      return;
    case "log_event":
      r.addEvent({
        opportunityId: op.opportunityId,
        type: op.type,
        summary: op.summary,
        channel: op.channel ?? "",
        date: op.date ?? new Date().toISOString(),
        setBallInCourt: op.ballInCourt,
      });
      return;
    case "schedule_interview": {
      const opp = doc.opportunities.find((o) => o.id === op.opportunityId);
      const wanted = op.roundName?.trim().toLowerCase();
      const round =
        (wanted ? opp?.interviewRounds.find((x) => x.name.toLowerCase() === wanted) : undefined) ?? opp?.interviewRounds.find((x) => x.status === "upcoming");
      r.scheduleInterview({
        opportunityId: op.opportunityId,
        roundId: round?.id,
        start: op.start,
        durationMinutes: op.durationMinutes,
        format: op.format,
        interviewers: op.interviewers,
      });
      return;
    }
    case "set_next_action":
      r.updateOpportunity(op.opportunityId, { nextAction: op.nextAction, nextActionDue: op.due });
      return;
    case "set_ball_in_court":
      r.updateOpportunity(op.opportunityId, { ballInCourt: op.ballInCourt });
      return;
    case "toggle_on_hold":
      r.setOnHold(op.opportunityId, op.onHold, op.resumeDate);
      return;
    case "create_opportunity": {
      const { kind: _kind, ...fields } = op;
      void _kind;
      r.createOpportunity({ ...fields, stageId: op.stageId ?? STAGE_IDS.applied, source: op.source ?? "Other" });
      return;
    }
    case "save_prep_notes":
      r.updateInterview(op.interviewId, { prepNotes: op.prepNotes });
      return;
    case "set_resume":
      r.updateOpportunity(op.opportunityId, { resumeVersionId: op.resumeVersionId });
      return;
    case "save_benefits":
      r.updateOpportunity(op.opportunityId, { benefits: { ...op.explanation, savedAt: new Date().toISOString() } });
      return;
  }
}

/**
 * Apply every op together, or none. Each op is validated again first, since
 * the person may have edited it. Returns the documents before and after.
 */
export function applyOps(repo: Repository, ops: Op[]) {
  return repo.batch((staging) => {
    const current = () => {
      const s = staging.getState();
      if (s.status !== "ready") throw new Error("Stored data couldn't be read, so nothing was changed.");
      return s.doc;
    };
    for (const op of ops) {
      const { kind, ...input } = op;
      const checked = parseOp(current(), kind, input);
      if (!checked.ok) throw new Error(`${checked.error} Nothing was changed.`);
      applyOne(staging, current(), checked.op);
    }
  });
}
