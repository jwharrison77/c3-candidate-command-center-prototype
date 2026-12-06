import type { Hire, OnboardingPhase, OnboardingTask, TaskKind, TaskOwner, WorkerType } from "@/lib/team/schema";
import { STATE_RULES, type RuleKey, type WorkState } from "@/lib/team/state-rules";

/**
 * Onboarding checklist templates. Employees and contractors differ on
 * purpose: employees complete Form I-9 and Form W-4 and join payroll and
 * benefits; contractors are paid as vendors, give a Form W-9 for 1099-NEC
 * reporting, and need a worker classification review instead of an I-9.
 *
 * Federal I-9 timing is well established (Section 1 by the first day of
 * work, Section 2 within 3 business days). State steps, like the withholding
 * form, the new-hire report window and required training, come from the
 * work state's rules in state-rules.ts, each with its source. Not legal advice.
 */

// ---------------------------------------------------------------------------
// Calendar dates (YYYY-MM-DD, local time)
// ---------------------------------------------------------------------------

export function toDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromDateString(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, days: number): string {
  const d = fromDateString(s);
  d.setDate(d.getDate() + days);
  return toDateString(d);
}

/** Add calendar months, keeping the day where the month allows it. */
export function addMonths(s: string, months: number): string {
  const d = fromDateString(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toDateString(d);
}

/** Add weekdays (Monday to Friday). Public holidays aren't counted. */
export function addBusinessDays(s: string, days: number): string {
  const d = fromDateString(s);
  const step = days < 0 ? -1 : 1;
  let left = Math.abs(days);
  while (left > 0) {
    d.setDate(d.getDate() + step);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) left -= 1;
  }
  return toDateString(d);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((fromDateString(to).getTime() - fromDateString(from).getTime()) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export interface TaskTemplate {
  key: string;
  phase: OnboardingPhase;
  title: string;
  detail?: string;
  owner: TaskOwner;
  kind: TaskKind;
  compliance?: boolean;
  /** Due this many calendar days from the start date (negative is before). */
  days?: number;
  /** Or this many business days after the start date. */
  businessDays?: number;
  /** Or this many calendar months after the start date. */
  months?: number;
  rule?: RuleKey;
  suggestedDate?: boolean;
}

export const EMPLOYEE_TEMPLATE: TaskTemplate[] = [
  { key: "offer", phase: "before-start", title: "Offer letter signed", owner: "hr", kind: "document", days: -10 },
  { key: "background", phase: "before-start", title: "Background check cleared", detail: "Get written consent first, and follow any state or local fair-chance rules", owner: "hr", kind: "compliance", compliance: true, days: -5 },
  { key: "welcome", phase: "before-start", title: "Welcome email with first-day details sent", owner: "manager", kind: "document", days: -3 },
  { key: "equipment", phase: "before-start", title: "Laptop and equipment shipped", owner: "it", kind: "equipment", days: -3 },
  { key: "accounts", phase: "before-start", title: "Accounts created (email, HR system, payroll)", owner: "it", kind: "access", days: -1 },
  { key: "i9-1", phase: "day-1", title: "Form I-9 Section 1 completed", detail: "The employee completes it no later than the first day of work", owner: "new-hire", kind: "compliance", compliance: true, days: 0 },
  { key: "w4", phase: "day-1", title: "Form W-4 submitted", detail: "Sets federal income tax withholding for payroll", owner: "new-hire", kind: "document", days: 0 },
  { key: "deposit", phase: "day-1", title: "Direct deposit set up", owner: "new-hire", kind: "document", days: 0 },
  { key: "handbook", phase: "day-1", title: "Handbook and policies acknowledged", owner: "new-hire", kind: "document", days: 0 },
  { key: "meet", phase: "day-1", title: "Meet manager and onboarding buddy", owner: "manager", kind: "check-in", days: 0 },
  { key: "i9-2", phase: "week-1", title: "Form I-9 Section 2 verified", detail: "The employer examines documents within 3 business days of the first day of work", owner: "hr", kind: "compliance", compliance: true, businessDays: 3 },
  { key: "everify", phase: "week-1", title: "E-Verify case created, if enrolled", detail: "Within 3 business days of the first day of work, after the I-9 is complete", owner: "hr", kind: "compliance", compliance: true, businessDays: 3 },
  { key: "training", phase: "week-1", title: "Security and conduct training completed", owner: "new-hire", kind: "training", days: 5 },
  { key: "benefits", phase: "day-30", title: "Benefits enrollment completed", detail: "Enrollment windows are often 30 days from the start date", owner: "new-hire", kind: "document", days: 30 },
  { key: "check-30", phase: "day-30", title: "30-day check-in", owner: "manager", kind: "check-in", days: 30 },
  { key: "check-60", phase: "day-60", title: "60-day check-in", owner: "manager", kind: "check-in", days: 60 },
  { key: "review-90", phase: "day-90", title: "90-day review and goals", owner: "manager", kind: "check-in", days: 90 },
];

export const CONTRACTOR_TEMPLATE: TaskTemplate[] = [
  { key: "sow", phase: "before-start", title: "Contract or statement of work signed", owner: "hr", kind: "document", days: -10 },
  { key: "classification", phase: "before-start", title: "Worker classification reviewed", detail: "Confirm the work fits contractor status under federal and state tests. Misclassification risks back taxes and penalties", owner: "hr", kind: "compliance", compliance: true, days: -7 },
  { key: "w9", phase: "before-start", title: "Form W-9 received", detail: "Gives the tax ID needed to file Form 1099-NEC. Contractors don't complete an I-9 or W-4", owner: "finance", kind: "compliance", compliance: true, days: -5 },
  { key: "nda", phase: "before-start", title: "NDA and IP assignment signed", owner: "hr", kind: "document", days: -5 },
  { key: "insurance", phase: "before-start", title: "Certificate of insurance received, if required", owner: "finance", kind: "document", days: -3 },
  { key: "vendor", phase: "before-start", title: "Vendor and payment setup completed", owner: "finance", kind: "access", days: -2 },
  { key: "access", phase: "before-start", title: "Limited system access granted, with an end date", owner: "it", kind: "access", days: -1 },
  { key: "kickoff", phase: "day-1", title: "Kickoff with the project owner", owner: "manager", kind: "check-in", days: 0 },
  { key: "scope", phase: "week-1", title: "Deliverables and invoicing schedule confirmed", owner: "manager", kind: "document", days: 5 },
  { key: "check-30", phase: "day-30", title: "30-day scope check", owner: "manager", kind: "check-in", days: 30 },
  { key: "decision", phase: "day-60", title: "Decide to extend, convert or end", detail: "Converting to an employee starts the employee checklist, including the I-9", owner: "manager", kind: "check-in", days: 60 },
  { key: "offboard", phase: "day-90", title: "Access removal planned for the contract end", owner: "it", kind: "access", days: 90 },
];

export const TEMPLATES: Record<WorkerType, TaskTemplate[]> = { employee: EMPLOYEE_TEMPLATE, contractor: CONTRACTOR_TEMPLATE };

export function dueDateFor(t: TaskTemplate, startDate: string): string {
  if (t.businessDays !== undefined) return addBusinessDays(startDate, t.businessDays);
  if (t.months !== undefined) return addMonths(startDate, t.months);
  return addDays(startDate, t.days ?? 0);
}

/** The steps a work state adds, placed after the template task they belong with. */
export function stateTasks(workerType: WorkerType, state: WorkState): { after: string; task: TaskTemplate }[] {
  const r = STATE_RULES[state];
  const report = r.newHireReport;
  if (workerType === "contractor") {
    if (!report.contractors.required) return [];
    return [
      {
        after: "scope",
        task: { key: "state-report", phase: "day-30", title: `${r.name} new-hire report filed for this contractor`, detail: `${report.contractors.detail}. Due within ${report.days} days`, owner: "hr", kind: "compliance", compliance: true, days: report.days, rule: "contractor-report" },
      },
    ];
  }
  const out: { after: string; task: TaskTemplate }[] = [];
  if (r.withholding) {
    out.push({ after: "w4", task: { key: "state-w4", phase: "day-1", title: `${r.name} Form ${r.withholding.form} submitted`, detail: `${r.withholding.name}, for state income tax withholding`, owner: "new-hire", kind: "document", days: 0, rule: "withholding" } });
  }
  r.atHire?.forEach((a, i) => out.push({ after: "handbook", task: { key: `state-at-hire-${i}`, phase: "day-1", title: a.title, detail: a.detail, owner: "hr", kind: "compliance", compliance: true, days: 0, rule: "at-hire" } }));
  out.push({ after: "everify", task: { key: "new-hire-report", phase: "day-30", title: `${r.name} new-hire report filed`, detail: report.basis, owner: "hr", kind: "compliance", compliance: true, days: report.days, rule: "new-hire-report" } });
  if (r.training) {
    const t = r.training;
    out.push({
      after: "review-90",
      task: { key: "state-training", phase: t.months ? "month-6" : "day-30", title: t.title, detail: t.detail, owner: "new-hire", kind: "training", compliance: true, days: t.days, months: t.months, rule: "training", suggestedDate: t.suggested },
    });
  }
  return out;
}

/** The template for a worker type with the work state's steps in place. */
export function templateFor(workerType: WorkerType, state: WorkState): TaskTemplate[] {
  const extra = stateTasks(workerType, state);
  return TEMPLATES[workerType].flatMap((t) => [t, ...extra.filter((e) => e.after === t.key).map((e) => e.task)]);
}

export function tasksFromTemplate(workerType: WorkerType, startDate: string, hireId: string, state: WorkState): OnboardingTask[] {
  return templateFor(workerType, state).map((t) => ({
    id: `${hireId}-${t.key}`,
    phase: t.phase,
    title: t.title,
    detail: t.detail,
    owner: t.owner,
    kind: t.kind,
    compliance: t.compliance ?? false,
    dueDate: dueDateFor(t, startDate),
    ...(t.rule ? { rule: { state, key: t.rule } } : {}),
    ...(t.suggestedDate ? { suggestedDate: true } : {}),
  }));
}

export interface NewHireInput {
  name: string;
  role: string;
  department: string;
  manager: string;
  workerType: WorkerType;
  workState: WorkState;
  startDate: string;
  endDate?: string;
}

export function createHire(input: NewHireInput, id: string): Hire {
  return { id, ...input, tasks: tasksFromTemplate(input.workerType, input.startDate, id, input.workState) };
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export const PHASE_LABELS: Record<OnboardingPhase, string> = {
  "before-start": "Before Start",
  "day-1": "Day 1",
  "week-1": "Week 1",
  "day-30": "First 30 Days",
  "day-60": "By 60 Days",
  "day-90": "By 90 Days",
  "month-6": "By 6 Months",
};

export const OWNER_LABELS: Record<TaskOwner, string> = {
  hr: "HR",
  manager: "Manager",
  it: "IT",
  finance: "Finance",
  "new-hire": "New Hire",
};

export const WORKER_LABELS: Record<WorkerType, string> = { employee: "Employee", contractor: "Contractor" };
