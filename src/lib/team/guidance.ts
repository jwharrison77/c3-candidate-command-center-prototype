/**
 * "What you'll need" for an onboarding task that's overdue or due within 2
 * days, keyed by the template task it came from. Plain guidance, not legal
 * advice; the state rules page carries sources for state deadlines.
 */

export const NEEDS_SOON_DAYS = 2;

export const WHAT_YOU_NEED: Record<string, string> = {
  offer: "The final offer letter and the hire's signature, through your e-signature tool.",
  background: "The candidate's signed disclosure and written consent before the check runs, plus any state or local fair-chance notice.",
  welcome: "The start date, arrival time and place, who to ask for, and what to bring on day one.",
  equipment: "A confirmed shipping address and the laptop and accessories assigned in your equipment list.",
  accounts: "The hire's legal name, role and start date, so IT, HR and payroll can each set up their part.",
  "i9-1": "The new hire completes Section 1 themselves, on or before day one. Don't tell them which documents to use.",
  w4: "The hire's own completed Form W-4 for payroll. Withholding choices are theirs to make.",
  deposit: "The hire enters bank details in the payroll portal themselves. Don't collect them by email or in C3.",
  handbook: "The current handbook version and a way to record the signed acknowledgment.",
  meet: "A calendar slot with the manager and the onboarding buddy on day one.",
  "i9-2":
    "The original, unexpired documents the employee chooses from the Form I-9 lists: one from List A, or one from List B and one from List C. Examine them yourself and complete Section 2.",
  everify: "The completed Form I-9 and access to your company's E-Verify account.",
  training: "Links to the security and conduct courses, and a way to confirm completion.",
  benefits: "The plan summaries and the enrollment deadline. The hire enters dependents' details in the benefits portal.",
  sow: "The final contract or statement of work, with scope, rate and end date, ready to sign.",
  classification: "The role description and how the work is directed, scheduled and paid, checked against the federal and your state's contractor tests.",
  w9: "A signed Form W-9 from the contractor, collected through a secure portal, not email.",
  nda: "Your current NDA and IP assignment templates, ready to sign.",
  insurance: "The contractor's certificate of insurance, if your contract requires one.",
  vendor: "The contractor's business details for your vendor record, and the approved rate and invoicing schedule.",
  access: "The list of systems the manager approved, and the contract end date for the account.",
  kickoff: "A meeting with the project owner, the deliverables list and who to contact for what.",
  scope: "The agreed deliverables and the invoicing dates, written down for both sides.",
  "state-report": "The details your state's new-hire reporting system asks for. Enter them in the state portal, not in C3.",
  "new-hire-report": "The details your state's new-hire reporting system asks for. Enter them in the state portal, not in C3.",
  "state-w4": "The hire's own completed state withholding form for payroll. Withholding choices are theirs to make.",
  "state-training": "The state-approved course link and a way to record the completion date.",
  email: "The hire's legal name, preferred name and start date.",
  hris: "The hire's legal name, role, manager, department and start date.",
  payroll: "The pay rate and pay schedule from the signed offer. The hire adds tax and bank details in the payroll portal.",
  rate: "The approved rate, the invoicing schedule and who signs off on invoices.",
  approve: "The list of systems the work needs, approved by the manager.",
  account: "The approved systems list and the contract end date, so access expires on time.",
  "check-30": "Thirty minutes with the manager and a short list of what's going well and what's blocked.",
  "check-60": "Thirty minutes with the manager and progress against the first goals.",
  "review-90": "The goals set at the start, feedback from the team and draft goals for the next quarter.",
  decision: "The manager's view of the work so far, the budget, and whether the role is still needed.",
  offboard: "The contract end date and the list of systems the contractor can reach.",
};

/** The "what you'll need" note for an onboarding task that's overdue or due within 2 days; undefined otherwise. */
export function whatYouNeed(item: { source: "onboarding" | "team"; key?: string; daysUntil: number }): string | undefined {
  if (item.source !== "onboarding" || !item.key || item.daysUntil > NEEDS_SOON_DAYS) return undefined;
  return guidanceFor(item.key);
}

/** Guidance for a task key. State notices at hire are numbered per state, so they share one note. */
export function guidanceFor(key: string): string | undefined {
  if (key.startsWith("state-at-hire-"))
    return "The state notice or form named in the task, given to the hire on day one, and a way to record that they received it.";
  return WHAT_YOU_NEED[key];
}
