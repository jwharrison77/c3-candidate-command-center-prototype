import { z } from "zod";
import { localInputToIsoWithOffset } from "@/lib/derive";
import {
  BALL_IN_COURT,
  CLOSED_REASONS,
  CONTACT_TYPES,
  EVENT_TYPES,
  INTERVIEW_FORMATS,
  ROUND_STATUSES,
  SCHEMA_VERSION,
  SOURCES,
  STAGE_IDS,
  WORK_MODES,
  compPackageSchema,
  isoDate,
  profileLinksSchema,
  validateDocument,
  type C3Document,
  type C3Event,
  type Contact,
  type Interview,
  type InterviewRound,
  type Opportunity,
  type ResumeVersion,
} from "@/lib/schema";

/**
 * Merge import: add records to the current document instead of replacing it.
 *
 * The "additions" format is deliberately forgiving so a person (or the AI
 * assistant they use, see ai-prompt.ts) can write it by hand: no UUIDs or
 * timestamps, events and interviews nest under their opportunity, contacts and
 * resumes are linked by short refs, and most fields have defaults.
 *
 * Matching keeps merges safe to repeat: an opportunity with the same company
 * and role title, a contact with the same email (or name and company) and a
 * resume with the same name are reused, never duplicated. Existing details are
 * kept; only blank fields are filled in, and only new activity is added.
 */

export const ADDITIONS_KIND = "c3-additions" as const;

const text = z.string().trim().min(1);
const ref = text;

/** A date-time with or without an offset. Without one, the viewer's zone is assumed. */
const looseDateTime = z.string().refine(
  (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) && !Number.isNaN(Date.parse(v)),
  { message: "Must be a date and time like 2026-12-07T10:00:00-05:00" },
);

const contactInput = z.object({
  ref,
  name: text,
  title: z.string().optional(),
  company: z.string().optional(),
  type: z.enum(CONTACT_TYPES),
  email: z.string().optional(),
  linkedinUrl: z.string().optional(),
  links: profileLinksSchema.optional(),
});

const resumeInput = z.object({
  ref,
  name: text,
  focus: z.string().default(""),
  fileUrl: z.string().optional(),
  createdDate: isoDate,
});

const eventInput = z.object({
  type: z.enum(EVENT_TYPES),
  channel: z.string().default(""),
  date: isoDate,
  summary: text,
});

const interviewInput = z.object({
  round: z.string().optional(),
  start: looseDateTime,
  durationMinutes: z.number().int().positive().max(24 * 60).default(60),
  format: z.enum(INTERVIEW_FORMATS),
  interviewers: z.array(z.string()).default([]),
  prepNotes: z.string().optional(),
  outcome: z.string().optional(),
});

const roundInput = z.union([
  text,
  z.object({ name: text, status: z.enum(ROUND_STATUSES).default("upcoming") }),
]);

const opportunityInput = z.object({
  company: text,
  roleTitle: text,
  stageId: text,
  source: z.enum(SOURCES).default("Other"),
  atsName: z.string().optional(),
  jobUrl: z.string().optional(),
  location: z.string().optional(),
  workMode: z.enum(WORK_MODES).optional(),
  ballInCourt: z.enum(BALL_IN_COURT).default("them"),
  nextAction: z.string().optional(),
  nextActionDue: isoDate.optional(),
  onHold: z.boolean().default(false),
  onHoldResumeDate: isoDate.optional(),
  closedReason: z.enum(CLOSED_REASONS).optional(),
  comp: compPackageSchema.optional(),
  notes: z.string().optional(),
  contactRefs: z.array(ref).default([]),
  resumeRef: ref.optional(),
  interviewRounds: z.array(roundInput).optional(),
  events: z.array(eventInput).default([]),
  interviews: z.array(interviewInput).default([]),
});

/**
 * The additions format has its own version, separate from the backup's
 * schemaVersion, so files written by AI tools keep working as the backup
 * format grows. Version 2 backups use the same additions shape.
 */
export const ADDITIONS_VERSION = 1 as const;

export const additionsSchema = z.object({
  schemaVersion: z.union([z.literal(ADDITIONS_VERSION), z.literal(SCHEMA_VERSION)]),
  kind: z.literal(ADDITIONS_KIND),
  contacts: z.array(contactInput).default([]),
  resumeVersions: z.array(resumeInput).default([]),
  opportunities: z.array(opportunityInput).default([]),
});
export type Additions = z.infer<typeof additionsSchema>;
type OpportunityInput = Additions["opportunities"][number];

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export type ImportInput =
  | { kind: "backup"; doc: C3Document }
  | { kind: "additions"; additions: Additions };

export type ImportParseResult = ({ ok: true } & ImportInput) | { ok: false; error: string };

/** Parse pasted or uploaded JSON as either a full backup or an additions file. */
export function parseImportJson(raw: string): ImportParseResult {
  let data: unknown;
  try {
    data = JSON.parse(stripCodeFence(raw));
  } catch {
    return { ok: false, error: "This isn't valid JSON, so C3 can't read it." };
  }
  if (data && typeof data === "object" && (data as { kind?: unknown }).kind === ADDITIONS_KIND) {
    const result = additionsSchema.safeParse(data);
    if (result.success) return { ok: true, kind: "additions", additions: result.data };
    const first = result.error.issues[0];
    const where = first?.path.length ? ` (at ${first.path.join(".")})` : "";
    return {
      ok: false,
      error: `This doesn't match the C3 import format${where}: ${first?.message ?? "unknown problem"}.`,
    };
  }
  const backup = validateDocument(data);
  return backup.ok ? { ok: true, kind: "backup", doc: backup.doc } : backup;
}

/** AI replies often wrap JSON in a Markdown code block; accept that. */
function stripCodeFence(raw: string): string {
  const fenced = raw.trim().match(/^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```$/);
  return fenced ? fenced[1] : raw;
}

// ---------------------------------------------------------------------------
// Converting a full backup into additions, so both merge the same way
// ---------------------------------------------------------------------------

export function backupToAdditions(doc: C3Document): Additions {
  const RECORD = ["id", "createdAt", "updatedAt"] as const;
  return {
    schemaVersion: ADDITIONS_VERSION,
    kind: ADDITIONS_KIND,
    contacts: doc.contacts.map((c) => ({ ref: c.id, ...withoutKeys(c, RECORD) })),
    resumeVersions: doc.resumeVersions.map((r) => ({ ref: r.id, ...withoutKeys(r, RECORD) })),
    opportunities: doc.opportunities.map((o) => {
      const roundName = (roundId?: string) => o.interviewRounds.find((r) => r.id === roundId)?.name;
      return {
        ...withoutKeys(o, [...RECORD, "contactIds", "resumeVersionId", "interviewRounds"]),
        contactRefs: o.contactIds,
        resumeRef: o.resumeVersionId,
        interviewRounds: o.interviewRounds.map((r) => ({ name: r.name, status: r.status })),
        events: doc.events
          .filter((e) => e.opportunityId === o.id)
          .map((e) => ({ type: e.type, channel: e.channel, date: e.date, summary: e.summary })),
        interviews: doc.interviews
          .filter((i) => i.opportunityId === o.id)
          .map((i) => ({
            round: roundName(i.roundId),
            start: i.start,
            durationMinutes: i.durationMinutes,
            format: i.format,
            interviewers: i.interviewers,
            prepNotes: i.prepNotes,
            outcome: i.outcome,
          })),
      };
    }),
  };
}

function withoutKeys<T extends object, K extends keyof T>(obj: T, keys: readonly K[]): Omit<T, K> {
  const copy = { ...obj };
  for (const k of keys) delete copy[k];
  return copy;
}

// ---------------------------------------------------------------------------
// Planning a merge
// ---------------------------------------------------------------------------

export interface MergeSummary {
  /** "Company: Role" of each opportunity that will be created. */
  newOpportunities: string[];
  /** Existing opportunities that gain activity or details. */
  updatedOpportunities: { label: string; events: number; interviews: number }[];
  /** Matches with nothing new to add. */
  unchangedOpportunities: number;
  /**
   * Incoming opportunities that didn't match exactly but look like one already
   * tracked (same company, one title contains the other once text in
   * parentheses is set aside). Each is merged into the existing card unless
   * the person chose "new" for its index in MergeOptions.resolutions.
   */
  possibleMatches: PossibleMatch[];
  newEvents: number;
  newInterviews: number;
  newContacts: number;
  reusedContacts: number;
  newResumes: number;
  reusedResumes: number;
}

export interface PossibleMatch {
  /** Position of the incoming opportunity in the import, the key for resolutions. */
  index: number;
  /** "Company: Role" of the incoming opportunity. */
  incoming: string;
  existingId: string;
  existingLabel: string;
  /** What this plan did with it. */
  choice: MatchChoice;
}

/** "existing": add to the card already tracked. "new": create a separate card. */
export type MatchChoice = "existing" | "new";
export type MatchResolutions = Partial<Record<number, MatchChoice>>;

export interface MergeOptions {
  now?: string;
  newId?: () => string;
  /** Per possible match, by incoming index. Missing means "existing". */
  resolutions?: MatchResolutions;
}

export type MergePlan = { ok: true; doc: C3Document; summary: MergeSummary } | { ok: false; error: string };

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const label = (o: { company: string; roleTitle: string }) => `${o.company}: ${o.roleTitle}`;

/** A role title for loose comparison: parenthesized text dropped, punctuation to spaces. */
function looseTitle(title: string): string {
  return norm(title.replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}]+/gu, " "));
}

/**
 * True when two titles are probably the same role: once text in parentheses
 * is set aside, one starts with or contains the other as whole words. So
 * "Senior Product Manager" matches "Senior Product Manager, HR Tech (contract
 * via Optomi)". Exact matches are handled before this is asked.
 */
export function titlesLookAlike(a: string, b: string): boolean {
  const x = looseTitle(a);
  const y = looseTitle(b);
  if (!x || !y) return false;
  return ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `);
}

/** The first tracked opportunity at the same company whose title looks alike, if any. */
export function findPossibleMatch<T extends { company: string; roleTitle: string }>(
  tracked: readonly T[],
  incoming: { company: string; roleTitle: string },
): T | undefined {
  return tracked.find((x) => norm(x.company) === norm(incoming.company) && titlesLookAlike(x.roleTitle, incoming.roleTitle));
}

/** Give an offset-less date-time the viewer's offset, as the schema requires one. */
function withOffset(value: string): string {
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) return value;
  return localInputToIsoWithOffset(value.slice(0, 16));
}

const sameInstant = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/** Fill only the optional fields the existing opportunity leaves blank. */
const FILLABLE = ["atsName", "jobUrl", "location", "workMode", "nextAction", "nextActionDue", "comp", "notes"] as const;

export function planMerge(current: C3Document, input: ImportInput, options: MergeOptions = {}): MergePlan {
  const now = options.now ?? new Date().toISOString();
  const makeId = options.newId ?? (() => crypto.randomUUID());
  const add = input.kind === "backup" ? backupToAdditions(input.doc) : input.additions;

  // -- checks that refer across records -------------------------------------
  const stageIds = new Set(current.workspace.stageConfig.stages.map((s) => s.id));
  const badStage = add.opportunities.find((o) => !stageIds.has(o.stageId));
  if (badStage) {
    return {
      ok: false,
      error: `"${label(badStage)}" uses the stage "${badStage.stageId}", which isn't one of your stages. Use a stage id from Settings, or copy a fresh AI prompt.`,
    };
  }
  const contactRefs = new Set<string>();
  for (const c of add.contacts) {
    if (contactRefs.has(c.ref)) return { ok: false, error: `Two contacts share the ref "${c.ref}". Each ref must be unique.` };
    contactRefs.add(c.ref);
  }
  const resumeRefs = new Set<string>();
  for (const r of add.resumeVersions) {
    if (resumeRefs.has(r.ref)) return { ok: false, error: `Two resume versions share the ref "${r.ref}". Each ref must be unique.` };
    resumeRefs.add(r.ref);
  }
  for (const o of add.opportunities) {
    const missing = o.contactRefs.find((r) => !contactRefs.has(r));
    if (missing) return { ok: false, error: `"${label(o)}" links to the contact "${missing}", which isn't in the contacts list.` };
    if (o.resumeRef && !resumeRefs.has(o.resumeRef)) {
      return { ok: false, error: `"${label(o)}" links to the resume "${o.resumeRef}", which isn't in the resume versions list.` };
    }
  }

  const summary: MergeSummary = {
    newOpportunities: [],
    updatedOpportunities: [],
    unchangedOpportunities: 0,
    possibleMatches: [],
    newEvents: 0,
    newInterviews: 0,
    newContacts: 0,
    reusedContacts: 0,
    newResumes: 0,
    reusedResumes: 0,
  };

  // -- contacts ---------------------------------------------------------------
  const contacts: Contact[] = [...current.contacts];
  const contactIdByRef = new Map<string, string>();
  for (const { ref: r, ...c } of add.contacts) {
    const match = contacts.find((x) =>
      c.email && x.email
        ? norm(c.email) === norm(x.email)
        : norm(c.name) === norm(x.name) && (!c.company || !x.company || norm(c.company) === norm(x.company)),
    );
    if (match) {
      contactIdByRef.set(r, match.id);
      summary.reusedContacts += 1;
    } else {
      const created: Contact = { ...c, id: makeId(), createdAt: now, updatedAt: now };
      contacts.push(created);
      contactIdByRef.set(r, created.id);
      summary.newContacts += 1;
    }
  }

  // -- resume versions --------------------------------------------------------
  const resumeVersions: ResumeVersion[] = [...current.resumeVersions];
  const resumeIdByRef = new Map<string, string>();
  for (const { ref: r, ...rv } of add.resumeVersions) {
    const match = resumeVersions.find((x) => norm(x.name) === norm(rv.name));
    if (match) {
      resumeIdByRef.set(r, match.id);
      summary.reusedResumes += 1;
    } else {
      const created: ResumeVersion = { ...rv, id: makeId(), createdAt: now, updatedAt: now };
      resumeVersions.push(created);
      resumeIdByRef.set(r, created.id);
      summary.newResumes += 1;
    }
  }

  // -- opportunities, events and interviews ---------------------------------
  let opportunities: Opportunity[] = [...current.opportunities];
  const events: C3Event[] = [...current.events];
  const interviews: Interview[] = [...current.interviews];

  const toRounds = (o: OpportunityInput): InterviewRound[] =>
    (o.interviewRounds ?? current.workspace.settings.defaultRounds).map((r) =>
      typeof r === "string"
        ? { id: makeId(), name: r, status: "upcoming" as const }
        : { id: makeId(), name: r.name, status: r.status },
    );

  /** Adds the input's events and interviews to `opp`, skipping ones already recorded. */
  const addActivity = (opp: Opportunity, o: OpportunityInput) => {
    let addedEvents = 0;
    let addedInterviews = 0;
    for (const e of o.events) {
      const dup = events.some(
        (x) =>
          x.opportunityId === opp.id &&
          x.type === e.type &&
          sameInstant(x.date, e.date) &&
          norm(x.summary) === norm(e.summary),
      );
      if (dup) continue;
      events.push({ ...e, opportunityId: opp.id, id: makeId(), createdAt: now, updatedAt: now });
      addedEvents += 1;
    }
    for (const i of o.interviews) {
      const start = withOffset(i.start);
      if (interviews.some((x) => x.opportunityId === opp.id && sameInstant(x.start, start))) continue;
      const { round, ...fields } = i;
      const roundId = round ? opp.interviewRounds.find((r) => norm(r.name) === norm(round))?.id : undefined;
      interviews.push({ ...fields, start, roundId, opportunityId: opp.id, id: makeId(), createdAt: now, updatedAt: now });
      addedInterviews += 1;
    }
    summary.newEvents += addedEvents;
    summary.newInterviews += addedInterviews;
    return { addedEvents, addedInterviews };
  };

  const closedStages = new Set(current.workspace.stageConfig.stages.filter((st) => st.group === "closed").map((st) => st.id));

  for (const [index, o] of add.opportunities.entries()) {
    const contactIds = o.contactRefs.map((r) => contactIdByRef.get(r)!);
    const resumeVersionId = o.resumeRef ? resumeIdByRef.get(o.resumeRef) : undefined;
    let existing = opportunities.find(
      (x) => norm(x.company) === norm(o.company) && norm(x.roleTitle) === norm(o.roleTitle),
    );
    if (!existing) {
      // Only cards tracked before this import, read in their latest form.
      const possible = findPossibleMatch(current.opportunities, o);
      if (possible) {
        const choice = options.resolutions?.[index] ?? "existing";
        summary.possibleMatches.push({ index, incoming: label(o), existingId: possible.id, existingLabel: label(possible), choice });
        if (choice === "existing") existing = opportunities.find((x) => x.id === possible.id);
      }
    }

    if (existing) {
      const patch: Partial<Opportunity> = {};
      const newContacts = contactIds.filter((id) => !existing.contactIds.includes(id));
      if (newContacts.length) patch.contactIds = [...existing.contactIds, ...newContacts];
      if (!existing.resumeVersionId && resumeVersionId) patch.resumeVersionId = resumeVersionId;
      for (const key of FILLABLE) {
        if (existing[key] === undefined || existing[key] === "") {
          if (o[key] !== undefined && o[key] !== "") Object.assign(patch, { [key]: o[key] });
        }
      }
      const { addedEvents, addedInterviews } = addActivity(existing, o);
      if (Object.keys(patch).length || addedEvents || addedInterviews) {
        const updated = { ...existing, ...patch, updatedAt: now };
        opportunities = opportunities.map((x) => (x.id === existing.id ? updated : x));
        summary.updatedOpportunities.push({ label: label(existing), events: addedEvents, interviews: addedInterviews });
      } else {
        summary.unchangedOpportunities += 1;
      }
      continue;
    }

    const fields = withoutKeys(o, ["contactRefs", "resumeRef", "interviewRounds", "events", "interviews", "closedReason"]);
    const created: Opportunity = {
      ...fields,
      id: makeId(),
      createdAt: now,
      updatedAt: now,
      contactIds,
      resumeVersionId,
      interviewRounds: toRounds(o),
      // The Closed stage always carries a reason; other stages never do.
      closedReason: o.stageId === STAGE_IDS.closed ? (o.closedReason ?? "Other") : undefined,
      // Nothing is pending on a closed card.
      ballInCourt: closedStages.has(o.stageId) ? "none" : o.ballInCourt,
    };
    opportunities.push(created);
    addActivity(created, o);
    summary.newOpportunities.push(label(created));
  }

  const next: C3Document = { ...current, opportunities, events, interviews, contacts, resumeVersions };
  const valid = validateDocument(JSON.parse(JSON.stringify(next)));
  if (!valid.ok) return { ok: false, error: valid.error };
  return { ok: true, doc: valid.doc, summary };
}

/** True when a merge would change nothing and there's no duplicate choice to offer. */
export function isEmptyMerge(s: MergeSummary): boolean {
  return (
    s.possibleMatches.length === 0 &&
    s.newOpportunities.length === 0 &&
    s.updatedOpportunities.length === 0 &&
    s.newContacts === 0 &&
    s.newResumes === 0
  );
}
