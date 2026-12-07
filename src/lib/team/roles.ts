import { readTeamViewer, writeTeamViewer } from "@/lib/store/storage";
import type { OnboardingTask, TaskOwner, TaskStep, TeamDoc } from "@/lib/team/schema";

/**
 * Roles in the Hiring Team demo. Each role sees a slice of the same data and
 * can change only what it owns. This previews role-based views: in the demo
 * anyone can switch roles, while a real product would decide the role at
 * sign-in and enforce it on the server.
 */

export const ROLES = ["hr-admin", "recruiter", "hiring-manager", "it"] as const;
export type Role = (typeof ROLES)[number];

export interface Viewer {
  role: Role;
  /** The recruiter or hiring manager being viewed as. */
  person?: string;
}

export const DEFAULT_VIEWER: Viewer = { role: "hr-admin" };

export const ROLE_LABELS: Record<Role, string> = {
  "hr-admin": "HR Admin",
  recruiter: "Recruiter",
  "hiring-manager": "Hiring Manager",
  it: "IT",
};

export const ROLE_SUMMARIES: Record<Role, string> = {
  "hr-admin": "Everything: requisitions, every new hire's checklist, compliance dates and trends.",
  recruiter: "Their own requisitions and candidate pipelines. They move candidates and make hires.",
  "hiring-manager": "Their requisitions, read only, and their new hires' checklists. They check off the tasks they own.",
  it: "Equipment and access tasks for every new hire, so laptops and accounts are ready on day 1.",
};

export const needsPerson = (role: Role) => role === "recruiter" || role === "hiring-manager";

/** The people who can be viewed as for a role, sorted by name. */
export function peopleFor(doc: TeamDoc, role: Role): string[] {
  const names = new Set<string>();
  if (role === "recruiter") doc.requisitions.forEach((r) => names.add(r.recruiter));
  if (role === "hiring-manager") {
    doc.requisitions.forEach((r) => names.add(r.hiringManager));
    doc.hires.forEach((h) => names.add(h.manager));
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/** A viewer whose person still exists in this document (after a reset, say). */
export function resolveViewer(doc: TeamDoc, viewer: Viewer): Viewer {
  if (!needsPerson(viewer.role)) return { role: viewer.role };
  const people = peopleFor(doc, viewer.role);
  if (!people.length) return DEFAULT_VIEWER;
  return { role: viewer.role, person: viewer.person && people.includes(viewer.person) ? viewer.person : people[0] };
}

/** IT's tasks, plus shared tasks with an IT step, so IT sees the whole handoff. */
const IT_OWNED = (t: OnboardingTask) => t.owner === "it" || !!t.steps?.some((s) => s.owner === "it");

/**
 * The document as this viewer sees it. Every view and number is worked out
 * from the scoped document, so the whole workspace follows the role. Changes
 * are made by id against the full document.
 */
export function scopeDoc(doc: TeamDoc, viewer: Viewer): TeamDoc {
  const scoped = scopeRecords(doc, viewer);
  if (scoped === doc) return doc;
  // Notes follow their record: no one reads notes on a candidate or hire they can't see.
  const candidates = new Set(scoped.candidates.map((c) => c.id));
  const hires = new Set(scoped.hires.map((h) => h.id));
  return { ...scoped, notes: doc.notes.filter((n) => (n.subject.kind === "candidate" ? candidates : hires).has(n.subject.id)) };
}

function scopeRecords(doc: TeamDoc, viewer: Viewer): TeamDoc {
  const v = resolveViewer(doc, viewer);
  switch (v.role) {
    case "hr-admin":
      return doc;
    case "recruiter": {
      const requisitions = doc.requisitions.filter((r) => r.recruiter === v.person);
      const ids = new Set(requisitions.map((r) => r.id));
      return { ...doc, requisitions, candidates: doc.candidates.filter((c) => ids.has(c.requisitionId)), hires: [], workers: [], compliance: [] };
    }
    case "hiring-manager": {
      const requisitions = doc.requisitions.filter((r) => r.hiringManager === v.person);
      const ids = new Set(requisitions.map((r) => r.id));
      return {
        ...doc,
        requisitions,
        candidates: doc.candidates.filter((c) => ids.has(c.requisitionId)),
        hires: doc.hires.filter((h) => h.manager === v.person),
        // Their direct reports, past and present.
        workers: doc.workers.filter((w) => w.manager === v.person),
        compliance: [],
      };
    }
    case "it":
      return {
        ...doc,
        requisitions: [],
        candidates: [],
        hires: doc.hires.map((h) => ({ ...h, tasks: h.tasks.filter(IT_OWNED) })).filter((h) => h.tasks.length),
        workers: [],
        compliance: [],
      };
  }
}

// ---------------------------------------------------------------------------
// What each role can open and change
// ---------------------------------------------------------------------------

export type Area = "requisitions" | "onboarding" | "compliance" | "trends" | "state-rules" | "people";

const AREAS: Record<Role, Area[]> = {
  "hr-admin": ["requisitions", "onboarding", "compliance", "trends", "state-rules", "people"],
  recruiter: ["requisitions", "people"],
  "hiring-manager": ["requisitions", "onboarding", "state-rules", "people"],
  it: ["onboarding"],
};

export const canSee = (v: Viewer, area: Area) => AREAS[v.role].includes(area);

/** Open, pause and add openings to requisitions, and move candidates. */
export const canManagePipeline = (v: Viewer) => v.role === "hr-admin" || v.role === "recruiter";

/** Start a checklist by hand, without a requisition. */
export const canAddHire = (v: Viewer) => v.role === "hr-admin";

function ownsWork(v: Viewer, owner: TaskOwner): boolean {
  if (v.role === "hr-admin") return true;
  if (v.role === "hiring-manager") return owner === "manager";
  if (v.role === "it") return owner === "it";
  return false;
}

/** Tasks with steps are checked off step by step, so the task itself has no checkbox. */
export const canCheckTask = (v: Viewer, t: OnboardingTask) => !t.steps?.length && ownsWork(v, t.owner);

export const canCheckStep = (v: Viewer, s: TaskStep) => ownsWork(v, s.owner);

/** Salary, pay rate and bill rate are HR only. */
export const canSeePay = (v: Viewer) => v.role === "hr-admin";

/** Rehire status, so recruiters know before they move a returning candidate forward. */
export const canSeeRehire = (v: Viewer) => v.role === "hr-admin" || v.role === "recruiter";

/** Choose who's responsible for a step. */
export const canAssign = (v: Viewer) => v.role === "hr-admin";

// ---------------------------------------------------------------------------
// The chosen viewer, kept for this tab and shared by the shell and the pages
// ---------------------------------------------------------------------------

const EVENT = "c3:team-viewer";
let cache: { raw: string | null; value: Viewer } = { raw: null, value: DEFAULT_VIEWER };

export function parseViewer(raw: string | null): Viewer {
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (v && (ROLES as readonly string[]).includes(v.role)) return { role: v.role, person: typeof v.person === "string" ? v.person : undefined };
  } catch {
    // Fall through to the default.
  }
  return DEFAULT_VIEWER;
}

export function readViewer(): Viewer {
  if (typeof window === "undefined") return DEFAULT_VIEWER;
  const raw = readTeamViewer();
  if (raw !== cache.raw) cache = { raw, value: parseViewer(raw) };
  return cache.value;
}

export const serverViewer = (): Viewer => DEFAULT_VIEWER;

export function writeViewer(v: Viewer): void {
  writeTeamViewer(JSON.stringify(v));
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeViewer(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}
