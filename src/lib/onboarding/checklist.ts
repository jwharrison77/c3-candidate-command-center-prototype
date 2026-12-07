import { compSummary } from "@/lib/derive";
import { addBusinessDays, addDays, daysBetween, toDateString } from "@/lib/team/onboarding";
import type { C3Document, OnboardingCategory, OnboardingInfo, OnboardingTask, Opportunity, TaskOwner } from "@/lib/schema";
import { STATE_RULES_LAST_REVIEWED, stateTaxRule, US_STATES, type StateCode } from "@/lib/onboarding/states";

/**
 * The onboarding checklist that fills itself in when an offer is accepted.
 * Every due date is worked out here from the start date; nothing is entered
 * twice. Guidance is plain language, not legal advice.
 */

export const NEEDS_SOON_DAYS = 2;
export const BENEFITS_DAYS_DEFAULT = 30;

export interface StartDetails {
  /** YYYY-MM-DD. */
  startDate: string;
  workState: StateCode;
  portalUrl?: string;
}

interface TemplateTask {
  key: string;
  category: OnboardingCategory;
  title: string;
  owner: TaskOwner;
  guidance: string;
  /** Due date from the start date and the day the checklist was made. */
  due: (start: string, today: string) => string;
  /** Online forms usually live in the employer's portal. */
  portal?: boolean;
}

/** Due `days` before the start date, but never before today. */
const before = (days: number) => (start: string, today: string) => {
  const d = addDays(start, -days);
  return d < today ? (today < start ? today : start) : d;
};
/** Due `days` after today, but never after the start date. */
const soon = (days: number) => (start: string, today: string) => {
  const d = addDays(today, days);
  return d > start ? start : d;
};
const onStart = (start: string) => start;

export const AGREEMENT_KEYS = new Set(["offer", "nda", "ip", "handbook"]);

const I9_DOCS_GUIDANCE =
  "Bring acceptable identity and work authorization documents, originals and unexpired: one from List A, or one from List B and one from List C. You choose which. Your employer must check them by the end of your third business day.";

function template(state: StateCode): TemplateTask[] {
  const rule = stateTaxRule(state);
  const stateName = US_STATES[state];
  const tasks: TemplateTask[] = [
    {
      key: "offer",
      category: "Agreements",
      title: "Review and sign the offer letter",
      owner: "me",
      due: soon(2),
      guidance: "Check the title, pay, start date and any conditions before you sign. Ask about anything that differs from what you discussed.",
    },
    {
      key: "background",
      category: "Pre-employment",
      title: "Background check consent",
      owner: "me",
      due: before(10),
      portal: true,
      guidance: "You'll get a disclosure and a consent form. Read what the check covers, then sign in the employer's portal.",
    },
    {
      key: "nda",
      category: "Agreements",
      title: "Sign the NDA",
      owner: "me",
      due: before(3),
      guidance: "A confidentiality agreement. Ask HR if anything about what's covered or how long it lasts is unclear.",
    },
    {
      key: "ip",
      category: "Agreements",
      title: "Sign the IP assignment agreement",
      owner: "me",
      due: before(3),
      guidance: "Says who owns work you create. List any side projects you want to keep, if the form asks.",
    },
    {
      key: "handbook",
      category: "Agreements",
      title: "Acknowledge the employee handbook",
      owner: "me",
      due: onStart,
      guidance: "Skim the policies on time off, conduct and equipment, then sign the acknowledgment.",
    },
    {
      key: "w4",
      category: "Tax",
      title: "Federal Form W-4",
      owner: "me",
      due: onStart,
      portal: true,
      guidance: "Tells payroll how much federal tax to withhold. Fill it in yourself in the employer's portal; the choices are yours.",
    },
  ];
  if (rule.hasStateIncomeTax) {
    tasks.push({
      key: "state-withholding",
      category: "Tax",
      title: rule.withholdingFormName ? `${stateName} Form ${rule.withholdingFormName}` : "State withholding form",
      owner: "me",
      due: onStart,
      portal: true,
      guidance: rule.withholdingFormName
        ? `Tells payroll how much ${stateName} tax to withhold. Fill it in yourself in the employer's portal.`
        : "Tells payroll how much state tax to withhold. Confirm the right form with your employer.",
    });
  }
  tasks.push(
    {
      key: "i9-1",
      category: "Eligibility",
      title: "Form I-9 Section 1",
      owner: "me",
      due: onStart,
      portal: true,
      guidance: "Your part of the employment eligibility form. Complete it no later than your first day of work.",
    },
    {
      key: "i9-2",
      category: "Eligibility",
      title: "Form I-9 Section 2 documents",
      owner: "both",
      due: (start) => addBusinessDays(start, 3),
      guidance: I9_DOCS_GUIDANCE,
    },
    {
      key: "deposit",
      category: "Payroll",
      title: "Set up direct deposit",
      owner: "me",
      due: onStart,
      portal: true,
      guidance: "Enter your bank details in the payroll portal yourself. Never send them by email, and don't store them in C3.",
    },
    {
      key: "benefits",
      category: "Benefits",
      title: "Enroll in benefits",
      owner: "me",
      due: (start) => addDays(start, BENEFITS_DAYS_DEFAULT),
      portal: true,
      guidance: "Choose health, dental and vision plans. Many employers give you 30 days from your start date; change the due date if yours differs.",
    },
    {
      key: "401k",
      category: "Benefits",
      title: "401(k) and beneficiaries",
      owner: "me",
      due: (start) => addDays(start, BENEFITS_DAYS_DEFAULT),
      portal: true,
      guidance: "Pick a contribution rate (enough to get any employer match) and name your beneficiaries.",
    },
    {
      key: "equipment",
      category: "Day one",
      title: "Equipment and accounts ready",
      owner: "employer",
      due: onStart,
      guidance: "Confirm where your laptop ships, and how you'll get your first logins on day one.",
    },
    {
      key: "withdraw",
      category: "Close out",
      title: "Withdraw from other active processes",
      owner: "me",
      due: soon(3),
      guidance: "Let other recruiters know you've accepted an offer. A short, gracious note keeps the door open.",
    },
  );
  return tasks;
}

/** The work state from the generated checklist, with notes shown under the Tax group. */
export function taxNote(workState: string): { text: string; lastReviewed: string } {
  const rule = stateTaxRule(workState);
  const name = US_STATES[workState as StateCode] ?? workState;
  const text = !rule.hasStateIncomeTax
    ? `${name} has no state income tax on wages, so there's no state withholding form.`
    : rule.listed
      ? `${name} uses Form ${rule.withholdingFormName}.`
      : rule.notes!;
  return { text, lastReviewed: STATE_RULES_LAST_REVIEWED };
}

export type NewTask = Omit<OnboardingTask, "id" | "createdAt" | "updatedAt">;

/** What was copied from the opportunity, in the order shown in the summary. */
export function carriedOver(doc: C3Document, opp: Opportunity, details: StartDetails): string[] {
  const contacts = opp.contactIds.map((id) => doc.contacts.find((c) => c.id === id)).filter((c) => !!c);
  const out = ["start date", "work state", "title"];
  if (contacts.some((c) => c.type === "hiring_manager")) out.push("manager");
  if (contacts.some((c) => c.type !== "hiring_manager")) out.push("contacts");
  if (compSummary(opp.comp)) out.push("comp");
  if (details.portalUrl) out.push("portal link");
  return out;
}

/**
 * The checklist for an accepted offer. Steps that already exist (by key) are
 * left alone, so accepting again never duplicates tasks or loses progress.
 */
export function generateChecklist(doc: C3Document, opp: Opportunity, details: StartDetails, now: Date): { tasks: NewTask[]; info: OnboardingInfo } {
  const today = toDateString(now);
  const existing = new Set(doc.onboardingTasks.filter((t) => t.opportunityId === opp.id && t.key).map((t) => t.key));
  const tasks = template(details.workState)
    .filter((t) => !existing.has(t.key))
    .map<NewTask>((t) => ({
      opportunityId: opp.id,
      key: t.key,
      category: t.category,
      title: t.title,
      owner: t.owner,
      dueDate: t.due(details.startDate, today),
      status: "Not started",
      guidance: t.guidance,
      portalUrl: t.portal ? details.portalUrl : undefined,
    }));
  return {
    tasks,
    info: {
      startDate: details.startDate,
      workState: details.workState,
      portalUrl: details.portalUrl,
      carriedOver: carriedOver(doc, opp, details),
      generatedAt: now.toISOString(),
    },
  };
}

// ---------------------------------------------------------------------------
// Progress and attention
// ---------------------------------------------------------------------------

export const tasksFor = (doc: C3Document, opportunityId: string) => doc.onboardingTasks.filter((t) => t.opportunityId === opportunityId);

export const isAgreement = (t: OnboardingTask) => t.category === "Agreements" || (t.key !== undefined && AGREEMENT_KEYS.has(t.key));

export interface ChecklistProgress {
  done: number;
  total: number;
  /** Days until the start date; negative once started. Undefined without one. */
  startsIn?: number;
  /** "7 of 12 tasks complete". */
  valueText: string;
  /** "7 of 12 done, starts in 9 days". */
  label: string;
}

export function checklistProgress(doc: C3Document, opp: Opportunity, now: Date): ChecklistProgress {
  const tasks = tasksFor(doc, opp.id);
  const done = tasks.filter((t) => t.status === "Done").length;
  const startsIn = opp.onboarding ? daysBetween(toDateString(now), opp.onboarding.startDate.slice(0, 10)) : undefined;
  const when =
    startsIn === undefined
      ? ""
      : startsIn > 1
        ? `, starts in ${startsIn} days`
        : startsIn === 1
          ? ", starts tomorrow"
          : startsIn === 0
            ? ", starts today"
            : `, started ${-startsIn} ${startsIn === -1 ? "day" : "days"} ago`;
  return { done, total: tasks.length, startsIn, valueText: `${done} of ${tasks.length} tasks complete`, label: `${done} of ${tasks.length} done${when}` };
}

export function agreementProgress(tasks: OnboardingTask[]): { signed: number; total: number; label: string } {
  const agreements = tasks.filter(isAgreement);
  const signed = agreements.filter((t) => t.signedDate).length;
  return { signed, total: agreements.length, label: `${signed} of ${agreements.length} signed` };
}

/** Agreements with unsigned ones first, then by due date. */
export function sortAgreements(tasks: OnboardingTask[]): OnboardingTask[] {
  return [...tasks].sort((a, b) => Number(!!a.signedDate) - Number(!!b.signedDate) || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
}

export interface DueTask {
  task: OnboardingTask;
  opportunity: Opportunity;
  /** Negative when overdue. */
  daysUntil: number;
}

/** Open tasks overdue or due within 2 days, most urgent first. Shown on Today. */
export function onboardingDueSoon(doc: C3Document, now: Date): DueTask[] {
  const today = toDateString(now);
  const out: DueTask[] = [];
  for (const task of doc.onboardingTasks) {
    if (task.status === "Done" || !task.dueDate) continue;
    const daysUntil = daysBetween(today, task.dueDate.slice(0, 10));
    if (daysUntil > NEEDS_SOON_DAYS) continue;
    const opportunity = doc.opportunities.find((o) => o.id === task.opportunityId);
    if (opportunity) out.push({ task, opportunity, daysUntil });
  }
  return out.sort((a, b) => a.daysUntil - b.daysUntil || a.task.title.localeCompare(b.task.title));
}
