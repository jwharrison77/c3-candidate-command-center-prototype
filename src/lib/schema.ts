import { z } from "zod";
import { LINK_KINDS } from "@/lib/links";

/** LinkedIn, GitHub, portfolio and other links. Only http and https addresses are shown as links. */
export const profileLinksSchema = z.partialRecord(z.enum(LINK_KINDS), z.string());

/**
 * C³ data model. One versioned document holds everything; it is validated
 * with zod on load and on import. Types are inferred from the schemas so the
 * two can never drift apart.
 */

export const SCHEMA_VERSION = 1 as const;

const isValidDate = (value: string) => !Number.isNaN(Date.parse(value));

/** Any ISO 8601 date or date-time string (e.g. "2026-12-04" or "2026-12-04T15:00:00-05:00"). */
export const isoDate = z
  .string()
  .min(1)
  .refine(isValidDate, { message: "Must be a valid ISO date" });

const id = z.uuid();

const baseRecord = {
  id,
  createdAt: isoDate,
  updatedAt: isoDate,
};

// ---------------------------------------------------------------------------
// Enumerations
// ---------------------------------------------------------------------------

export const WORKSPACE_TYPES = ["candidate", "agency"] as const;
export const SOURCES = ["LinkedIn", "Email", "ATS", "Referral", "Direct", "Other"] as const;
export const WORK_MODES = ["Remote", "Hybrid", "Onsite"] as const;
export const BALL_IN_COURT = ["me", "them"] as const;
export const CLOSED_REASONS = ["Withdrew", "Ghosted", "Role filled", "Other"] as const;
export const ROUND_STATUSES = ["upcoming", "done", "skipped"] as const;
export const RATE_TYPES = ["salary", "hourly", "contract"] as const;
export const EVENT_TYPES = [
  "outreach",
  "applied",
  "email",
  "call",
  "screen",
  "interview",
  "feedback",
  "comp_mentioned",
  "rejection",
  "offer",
  "note",
] as const;
/** How the person would be paid: W-2 employee, 1099 contractor, or corp-to-corp. */
export const EMPLOYMENT_TYPES = ["w2", "1099", "c2c"] as const;
/**
 * When overtime starts for non-exempt employees. Federal law only counts
 * hours over 40 a week; some states also count hours over a daily limit.
 */
export const OVERTIME_RULES = ["weekly", "daily-8", "california", "california-4x10", "daily-12"] as const;
export const INTERVIEW_FORMATS = ["Phone", "Recorded", "Zoom", "Onsite"] as const;
export const CONTACT_TYPES = ["recruiter", "hiring_manager", "referrer", "interviewer"] as const;
export const STAGE_GROUPS = ["prospecting", "active", "placed", "closed"] as const;

export type Source = (typeof SOURCES)[number];
export type WorkMode = (typeof WORK_MODES)[number];
export type BallInCourt = (typeof BALL_IN_COURT)[number];
export type ClosedReason = (typeof CLOSED_REASONS)[number];
export type RoundStatus = (typeof ROUND_STATUSES)[number];
export type RateType = (typeof RATE_TYPES)[number];
export type EventType = (typeof EVENT_TYPES)[number];
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type OvertimeRule = (typeof OVERTIME_RULES)[number];
export type InterviewFormat = (typeof INTERVIEW_FORMATS)[number];
export type ContactType = (typeof CONTACT_TYPES)[number];
export type StageGroup = (typeof STAGE_GROUPS)[number];

// ---------------------------------------------------------------------------
// Stages
// ---------------------------------------------------------------------------

export const stageSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  group: z.enum(STAGE_GROUPS),
  hidden: z.boolean().default(false),
});
export type Stage = z.infer<typeof stageSchema>;

/** Array order is display order within each group. Groups themselves are fixed. */
export const stageConfigSchema = z.object({
  stages: z.array(stageSchema).min(1),
});
export type StageConfig = z.infer<typeof stageConfigSchema>;

/**
 * Stable ids for the default stages. Some carry behaviour (celebrations,
 * closed reasons, resume response rate), so behaviour keys off the id, never
 * the display name, and stages stay safe to rename.
 */
export const STAGE_IDS = {
  watching: "watching",
  toApply: "to-apply",
  contacted: "contacted",
  applied: "applied",
  screening: "screening",
  interviewing: "interviewing",
  offer: "offer",
  offerAccepted: "offer-accepted",
  onboarding: "onboarding",
  converted: "converted",
  contractEnded: "contract-ended",
  terminated: "terminated",
  rejected: "rejected",
  closed: "closed",
} as const;

export const DEFAULT_STAGES: Stage[] = [
  { id: STAGE_IDS.watching, name: "Watching", group: "prospecting", hidden: false },
  { id: STAGE_IDS.toApply, name: "To Apply", group: "prospecting", hidden: false },
  { id: STAGE_IDS.contacted, name: "Contacted", group: "active", hidden: false },
  { id: STAGE_IDS.applied, name: "Applied / Submitted", group: "active", hidden: false },
  { id: STAGE_IDS.screening, name: "Recruiter Screening", group: "active", hidden: false },
  { id: STAGE_IDS.interviewing, name: "Interviewing", group: "active", hidden: false },
  { id: STAGE_IDS.offer, name: "Offer", group: "active", hidden: false },
  { id: STAGE_IDS.offerAccepted, name: "Offer Accepted", group: "placed", hidden: false },
  { id: STAGE_IDS.onboarding, name: "Onboarding", group: "placed", hidden: false },
  { id: STAGE_IDS.converted, name: "Converted", group: "placed", hidden: false },
  { id: STAGE_IDS.contractEnded, name: "Contract Ended", group: "placed", hidden: false },
  { id: STAGE_IDS.terminated, name: "Terminated", group: "placed", hidden: false },
  { id: STAGE_IDS.rejected, name: "Rejected", group: "closed", hidden: false },
  { id: STAGE_IDS.closed, name: "Closed", group: "closed", hidden: false },
];

export const DEFAULT_ROUND_NAMES = ["Screening", "Hiring Manager", "Final"];

// ---------------------------------------------------------------------------
// Pay terms (shared by an opportunity's comp and the person's current pay)
// ---------------------------------------------------------------------------

/**
 * Details that turn a posted number into a comparable yearly value (see
 * lib/pay.ts). All optional: anything left out is filled with a stated
 * assumption, never silently.
 */
const payTerms = {
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  /** Exempt from overtime (typical for salaried roles). */
  exempt: z.boolean().optional(),
  hoursPerWeek: z.number().positive().max(100).optional(),
  /** Workdays a week, so daily overtime rules know how long each day is. */
  daysPerWeek: z.number().int().min(1).max(7).optional(),
  overtimeRule: z.enum(OVERTIME_RULES).optional(),
  paidHolidays: z.number().min(0).max(60).optional(),
  paidTimeOffDays: z.number().min(0).max(120).optional(),
  /** Health and similar benefits offered at all. */
  benefitsOffered: z.boolean().optional(),
  /** What the employer pays toward benefits you'd use, per year. */
  benefitsValue: z.number().nonnegative().optional(),
  retirementMatchPercent: z.number().min(0).max(100).optional(),
  bonusTargetPercent: z.number().min(0).max(1000).optional(),
};

export const compPackageSchema = z.object({
  rateType: z.enum(RATE_TYPES),
  baseMin: z.number().nonnegative().optional(),
  baseMax: z.number().nonnegative().optional(),
  bonus: z.string().optional(),
  equity: z.string().optional(),
  benefitsNotes: z.string().optional(),
  pto: z.string().optional(),
  postedRange: z.string().optional(),
  source: z.string().optional(),
  /** Length of a contract, so a contract total can be compared per year. */
  contractMonths: z.number().positive().max(120).optional(),
  ...payTerms,
});
export type CompPackage = z.infer<typeof compPackageSchema>;

export const currentPaySchema = z.object({
  rateType: z.enum(["salary", "hourly"]),
  amount: z.number().nonnegative(),
  /** e.g. "Acme (most recent)". */
  label: z.string().optional(),
  ...payTerms,
});
export type CurrentPay = z.infer<typeof currentPaySchema>;

/** The person's own pay baseline and assumptions for Compare Pay. */
export const payProfileSchema = z.object({
  current: currentPaySchema.optional(),
  /** Holidays plus vacation days the person expects to take in a year. */
  daysOffPerYear: z.number().int().min(0).max(120).default(20),
  /** Yearly cost to cover health insurance themselves when a job doesn't. 0 when covered elsewhere. */
  healthCoverageCost: z.number().nonnegative().default(0),
  /** City and state, for market and tax questions. */
  homeLocation: z.string().optional(),
});
export type PayProfile = z.infer<typeof payProfileSchema>;

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

export const workspaceSchema = z.object({
  ...baseRecord,
  type: z.enum(WORKSPACE_TYPES),
  name: z.string().min(1),
  stageConfig: stageConfigSchema,
  settings: z.object({
    hideComp: z.boolean(),
    staleAfterDays: z.number().int().min(1).max(365).default(5),
    /** Template for new opportunities' interview rounds (Settings → Interview rounds). */
    defaultRounds: z.array(z.string().trim().min(1)).default(DEFAULT_ROUND_NAMES),
    /** Compare Pay baseline and assumptions. */
    pay: payProfileSchema.optional(),
    /** The person's own profile links, ready to copy into applications. */
    profileLinks: profileLinksSchema.optional(),
  }),
});
export type Workspace = z.infer<typeof workspaceSchema>;
export type WorkspaceSettings = Workspace["settings"];


export const interviewRoundSchema = z.object({
  id,
  name: z.string().trim().min(1),
  status: z.enum(ROUND_STATUSES),
});
export type InterviewRound = z.infer<typeof interviewRoundSchema>;

export const opportunitySchema = z.object({
  ...baseRecord,
  company: z.string().trim().min(1),
  roleTitle: z.string().trim().min(1),
  stageId: z.string().min(1),
  source: z.enum(SOURCES),
  atsName: z.string().optional(),
  jobUrl: z.string().optional(),
  location: z.string().optional(),
  workMode: z.enum(WORK_MODES).optional(),
  ballInCourt: z.enum(BALL_IN_COURT),
  nextAction: z.string().optional(),
  nextActionDue: isoDate.optional(),
  onHold: z.boolean(),
  onHoldResumeDate: isoDate.optional(),
  closedReason: z.enum(CLOSED_REASONS).optional(),
  resumeVersionId: id.optional(),
  contactIds: z.array(id),
  interviewRounds: z.array(interviewRoundSchema),
  comp: compPackageSchema.optional(),
  notes: z.string().optional(),
});
export type Opportunity = z.infer<typeof opportunitySchema>;

export const eventSchema = z.object({
  ...baseRecord,
  opportunityId: id,
  type: z.enum(EVENT_TYPES),
  channel: z.string(),
  date: isoDate,
  summary: z.string(),
});
export type C3Event = z.infer<typeof eventSchema>;

export const interviewSchema = z.object({
  ...baseRecord,
  opportunityId: id,
  roundId: id.optional(),
  /** ISO date-time including a timezone offset. */
  start: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int().positive().max(24 * 60),
  format: z.enum(INTERVIEW_FORMATS),
  interviewers: z.array(z.string()),
  prepNotes: z.string().optional(),
  outcome: z.string().optional(),
});
export type Interview = z.infer<typeof interviewSchema>;

export const contactSchema = z.object({
  ...baseRecord,
  name: z.string().trim().min(1),
  title: z.string().optional(),
  company: z.string().optional(),
  type: z.enum(CONTACT_TYPES),
  email: z.string().optional(),
  linkedinUrl: z.string().optional(),
  /** GitHub, portfolio and other links. LinkedIn stays in linkedinUrl. */
  links: profileLinksSchema.optional(),
});
export type Contact = z.infer<typeof contactSchema>;

export const resumeVersionSchema = z.object({
  ...baseRecord,
  name: z.string().trim().min(1),
  focus: z.string(),
  fileUrl: z.string().optional(),
  createdDate: isoDate,
});
export type ResumeVersion = z.infer<typeof resumeVersionSchema>;

export const documentSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  workspace: workspaceSchema,
  opportunities: z.array(opportunitySchema),
  events: z.array(eventSchema),
  interviews: z.array(interviewSchema),
  contacts: z.array(contactSchema),
  resumeVersions: z.array(resumeVersionSchema),
});
export type C3Document = z.infer<typeof documentSchema>;

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

export type ParseResult =
  | { ok: true; doc: C3Document }
  | { ok: false; error: string };

/** Parse a raw JSON string into a validated document, with a plain-language error. */
export function parseDocumentJson(raw: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "This file isn't valid JSON, so it can't be a C3 backup." };
  }
  return validateDocument(data);
}

export function validateDocument(data: unknown): ParseResult {
  const result = documentSchema.safeParse(data);
  if (result.success) {
    const integrity = checkIntegrity(result.data);
    if (integrity) return { ok: false, error: integrity };
    return { ok: true, doc: result.data };
  }
  const first = result.error.issues[0];
  const where = first?.path.length ? ` (at ${first.path.join(".")})` : "";
  if (first?.path[0] === "schemaVersion") {
    return { ok: false, error: "This file isn't a C3 version 1 backup." };
  }
  return {
    ok: false,
    error: `This file doesn't match the C3 backup format${where}: ${first?.message ?? "unknown problem"}.`,
  };
}

/** Cross-record checks zod can't express per field. Returns a message or null. */
function checkIntegrity(doc: C3Document): string | null {
  const stageIds = new Set(doc.workspace.stageConfig.stages.map((s) => s.id));
  if (stageIds.size !== doc.workspace.stageConfig.stages.length) {
    return "This file has two stages with the same id.";
  }
  const missingStage = doc.opportunities.find((o) => !stageIds.has(o.stageId));
  if (missingStage) {
    return `The opportunity "${missingStage.company}" points at a stage that doesn't exist.`;
  }
  const oppIds = new Set(doc.opportunities.map((o) => o.id));
  if (doc.events.some((e) => !oppIds.has(e.opportunityId))) {
    return "This file has activity for an opportunity that doesn't exist.";
  }
  if (doc.interviews.some((i) => !oppIds.has(i.opportunityId))) {
    return "This file has an interview for an opportunity that doesn't exist.";
  }
  return null;
}
