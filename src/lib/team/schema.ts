import { z } from "zod";
import { LINK_KINDS } from "@/lib/links";
import { WORK_STATES } from "@/lib/team/state-rules";

/**
 * Hiring Team workspace (demo). A separate document from the candidate one:
 * an internal HR or recruiting team's requisitions, new hires and their
 * onboarding checklists, team-level compliance dates, and monthly history.
 *
 * Dates are plain calendar dates (YYYY-MM-DD) in the browser's time zone,
 * because onboarding deadlines are counted in days, not hours.
 */

/**
 * 2: candidates are records, and pipeline counts are worked out from them.
 * 3: requisitions and hires have a work state, and tasks name the state rule behind them.
 * 4: tasks and their steps have named assignees and record who completed them and
 *    when, the team has members, hires have an email for the welcome email, and
 *    candidates have profile links.
 * 5: notes on candidates and new hires, with @mentions of team members.
 * 6: workers (current and former employees and contractors) with pay, hire
 *    and termination dates and rehire status, and offer pay on candidates.
 */
export const TEAM_SCHEMA_VERSION = 6;

export const WORKER_TYPES = ["employee", "contractor"] as const;
export const REQ_STATUSES = ["open", "on-hold", "filled"] as const;
export const PRIORITIES = ["critical", "high", "normal"] as const;
/** Active stages, in order, then the two ways a candidate leaves the pipeline without being hired. */
export const PIPELINE_STAGES = ["applied", "screening", "interviewing", "offer"] as const;
export const CANDIDATE_STAGES = [...PIPELINE_STAGES, "hired", "not-selected", "withdrew"] as const;
export const CANDIDATE_SOURCES = ["Career Site", "LinkedIn", "Referral", "Job Board", "Agency", "Internal"] as const;
export const ONBOARDING_PHASES = ["before-start", "day-1", "week-1", "day-30", "day-60", "day-90", "month-6"] as const;
export const RULE_KEYS = ["new-hire-report", "contractor-report", "withholding", "at-hire", "training"] as const;
export const TASK_OWNERS = ["hr", "manager", "it", "finance", "new-hire"] as const;
/** Teams whose members can be assigned steps. Managers and new hires are named on the hire. */
export const MEMBER_GROUPS = ["hr", "it", "finance"] as const;
export const TASK_KINDS = ["document", "compliance", "equipment", "access", "training", "check-in"] as const;
export const CADENCES = ["one-time", "monthly", "quarterly", "annual"] as const;
/** Whether a former worker can be hired again. "check-with-hr" means it depends on why they left. */
export const REHIRE_STATUSES = ["eligible", "check-with-hr", "not-eligible"] as const;

export type WorkerType = (typeof WORKER_TYPES)[number];
export type ReqStatus = (typeof REQ_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type PipelineStage = (typeof PIPELINE_STAGES)[number];
export type CandidateStage = (typeof CANDIDATE_STAGES)[number];
export type CandidateSource = (typeof CANDIDATE_SOURCES)[number];
export type OnboardingPhase = (typeof ONBOARDING_PHASES)[number];
export type TaskOwner = (typeof TASK_OWNERS)[number];
export type MemberGroup = (typeof MEMBER_GROUPS)[number];
export type TaskKind = (typeof TASK_KINDS)[number];
export type Cadence = (typeof CADENCES)[number];
export type RehireStatus = (typeof REHIRE_STATUSES)[number];

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date");
const count = z.number().int().min(0);
const money = z.number().min(0);

/**
 * Pay, in US dollars. Salaried employees have a salary; hourly employees and
 * contractors have an hourly rate. Contractors placed by an agency also have
 * a bill rate: what the agency charges per hour.
 */
const pay = {
  /** Annual salary. */
  salary: money.optional(),
  /** Hourly pay rate. */
  payRate: money.optional(),
  /** Hourly bill rate, for contractors. */
  billRate: money.optional(),
};

export const requisitionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  department: z.string().min(1),
  hiringManager: z.string().min(1),
  recruiter: z.string().min(1),
  location: z.string().min(1),
  /** Where the work happens, which decides the state rules. For remote roles, the employee's state. */
  workState: z.enum(WORK_STATES),
  workerType: z.enum(WORKER_TYPES),
  headcount: z.number().int().min(1),
  filled: count,
  priority: z.enum(PRIORITIES),
  status: z.enum(REQ_STATUSES),
  openedAt: date,
  targetStartDate: date,
  /** Offers answered so far, including ones from before these candidates. */
  offersAccepted: count,
  offersDeclined: count,
});
export type Requisition = z.infer<typeof requisitionSchema>;

export const candidateSchema = z.object({
  id: z.string().min(1),
  requisitionId: z.string().min(1),
  name: z.string().min(1),
  source: z.enum(CANDIDATE_SOURCES),
  stage: z.enum(CANDIDATE_STAGES),
  appliedAt: date,
  /** When the candidate entered the current stage, for time in stage. */
  stageChangedAt: date,
  /** Set when hired, linking to the onboarding record. */
  hireId: z.string().optional(),
  /** LinkedIn, GitHub, a portfolio or another site. Only http and https addresses are saved. */
  links: z.partialRecord(z.enum(LINK_KINDS), z.string()).optional(),
  /** The pay offered, once there's an offer. */
  ...pay,
});
export type Candidate = z.infer<typeof candidateSchema>;

export const teamMemberSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  group: z.enum(MEMBER_GROUPS),
});
export type TeamMember = z.infer<typeof teamMemberSchema>;

/**
 * One part of a task that several people share, like the payroll record in
 * "Accounts created". The task is done when every step is done.
 */
/** Who checked something off, and the exact time, for the record. Cleared when it's reopened. */
const completion = {
  completedBy: z.string().optional(),
  /** ISO date and time. */
  completedAt: z.string().optional(),
};

export const taskStepSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  owner: z.enum(TASK_OWNERS),
  /** The person responsible, by name. */
  assignee: z.string().optional(),
  doneAt: date.optional(),
  ...completion,
});
export type TaskStep = z.infer<typeof taskStepSchema>;

export const onboardingTaskSchema = z.object({
  id: z.string().min(1),
  /** The template task this came from, like "welcome". */
  key: z.string().optional(),
  phase: z.enum(ONBOARDING_PHASES),
  title: z.string().min(1),
  detail: z.string().optional(),
  owner: z.enum(TASK_OWNERS),
  kind: z.enum(TASK_KINDS),
  /** A legal or regulatory deadline, shown with a Compliance badge. */
  compliance: z.boolean(),
  dueDate: date,
  doneAt: date.optional(),
  ...completion,
  /** The person responsible, by name. Tasks with steps are assigned step by step. */
  assignee: z.string().optional(),
  /** The state rule this task comes from, for its source and checked date. */
  rule: z.object({ state: z.enum(WORK_STATES), key: z.enum(RULE_KEYS) }).optional(),
  /** The due date is the demo's suggestion, because the state sets no fixed deadline. */
  suggestedDate: z.boolean().optional(),
  /** When set, the task is done once every step is done. */
  steps: z.array(taskStepSchema).optional(),
});
export type OnboardingTask = z.infer<typeof onboardingTaskSchema>;

export const hireSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: z.string().min(1),
  department: z.string().min(1),
  manager: z.string().min(1),
  /** Personal email before the first day, for the welcome email. */
  email: z.string().optional(),
  workerType: z.enum(WORKER_TYPES),
  workState: z.enum(WORK_STATES),
  startDate: date,
  /** Contract end date, for contractors. */
  endDate: date.optional(),
  requisitionId: z.string().optional(),
  tasks: z.array(onboardingTaskSchema),
});
export type Hire = z.infer<typeof hireSchema>;

/**
 * Someone who works or has worked here: an employee or a contractor. New
 * hires link to their onboarding record. Pay and rehire status are sensitive,
 * so only HR sees pay, and only HR and recruiters see rehire status.
 */
export const workerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  title: z.string().min(1),
  department: z.string().min(1),
  manager: z.string().optional(),
  workerType: z.enum(WORKER_TYPES),
  hireDate: date,
  /** Contract end date, for contractors still working here. */
  endDate: date.optional(),
  /** Last day worked. A future date means they're leaving. */
  terminationDate: date.optional(),
  /** Set when they leave. */
  rehire: z.enum(REHIRE_STATUSES).optional(),
  /** Their onboarding record, for new hires. */
  hireId: z.string().optional(),
  ...pay,
});
export type Worker = z.infer<typeof workerSchema>;

export const complianceItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  detail: z.string(),
  cadence: z.enum(CADENCES),
  owner: z.enum(TASK_OWNERS),
  dueDate: date,
  doneAt: date.optional(),
});
export type ComplianceItem = z.infer<typeof complianceItemSchema>;

export const NOTE_SUBJECTS = ["candidate", "hire"] as const;
export type NoteSubjectKind = (typeof NOTE_SUBJECTS)[number];

export const noteSchema = z.object({
  id: z.string().min(1),
  /** What the note is about. */
  subject: z.object({ kind: z.enum(NOTE_SUBJECTS), id: z.string().min(1) }),
  /** Who wrote it, by name. */
  author: z.string().min(1),
  body: z.string().min(1),
  /** People mentioned with @Name, by name. */
  mentions: z.array(z.string()),
  /** Set when the note shares a candidate with someone. */
  share: z.boolean().optional(),
  /** ISO date and time. */
  createdAt: z.string().min(1),
});
export type Note = z.infer<typeof noteSchema>;
export type NoteSubject = Note["subject"];

export const monthlyStatSchema = z.object({
  /** YYYY-MM */
  month: z.string().regex(/^\d{4}-\d{2}$/),
  hires: count,
  avgDaysToFill: z.number().min(0),
});
export type MonthlyStat = z.infer<typeof monthlyStatSchema>;

export const teamDocSchema = z.object({
  schemaVersion: z.literal(TEAM_SCHEMA_VERSION),
  company: z.string().min(1),
  /** HR, IT and Finance people who can be assigned steps. */
  members: z.array(teamMemberSchema),
  requisitions: z.array(requisitionSchema),
  candidates: z.array(candidateSchema),
  hires: z.array(hireSchema),
  /** Current and former employees and contractors. */
  workers: z.array(workerSchema),
  compliance: z.array(complianceItemSchema),
  /** Newest last. */
  notes: z.array(noteSchema),
  /** Oldest first. The last entry is the current month. */
  history: z.array(monthlyStatSchema),
});
export type TeamDoc = z.infer<typeof teamDocSchema>;

export function parseTeamJson(raw: string): TeamDoc | null {
  try {
    const parsed = teamDocSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
