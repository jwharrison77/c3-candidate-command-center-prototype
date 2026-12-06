import { addDays, createHire, toDateString } from "@/lib/team/onboarding";
import { TEAM_SCHEMA_VERSION, type ComplianceItem, type Hire, type MonthlyStat, type Requisition, type TeamDoc } from "@/lib/team/schema";

/**
 * Fictional hiring team for the demo: a 600-person healthcare services
 * company. Every name is invented. Dates are relative to `now`, so the demo
 * always shows things due today, this week and overdue.
 */

const COMPANY = "Northbeam Health (fictional)";

function req(
  today: string,
  r: Omit<Requisition, "openedAt" | "targetStartDate"> & { openedDaysAgo: number; targetInDays: number },
): Requisition {
  const { openedDaysAgo, targetInDays, ...rest } = r;
  return { ...rest, openedAt: addDays(today, -openedDaysAgo), targetStartDate: addDays(today, targetInDays) };
}

/**
 * A hire whose checklist is done up to today, except the task keys left open
 * (which then show as overdue or due soon).
 */
function hire(
  today: string,
  h: { id: string; name: string; role: string; department: string; manager: string; workerType: Hire["workerType"]; startInDays: number; contractMonths?: number; requisitionId?: string; open?: string[] },
): Hire {
  const startDate = addDays(today, h.startInDays);
  const base = createHire(
    {
      name: h.name,
      role: h.role,
      department: h.department,
      manager: h.manager,
      workerType: h.workerType,
      startDate,
      endDate: h.contractMonths ? addDays(startDate, h.contractMonths * 30) : undefined,
    },
    h.id,
  );
  const open = new Set((h.open ?? []).map((k) => `${h.id}-${k}`));
  return {
    ...base,
    requisitionId: h.requisitionId,
    tasks: base.tasks.map((t) => (t.dueDate < today && !open.has(t.id) ? { ...t, doneAt: t.dueDate } : t)),
  };
}

function history(now: Date): MonthlyStat[] {
  // Twelve months, oldest first, ending with the current month.
  const hires = [9, 11, 8, 14, 12, 10, 15, 13, 11, 16, 12, 7];
  const days = [48, 46, 51, 44, 42, 45, 40, 41, 43, 38, 39, 37];
  return hires.map((h, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
    return { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, hires: h, avgDaysToFill: days[i] };
  });
}

/** Next occurrence of a month and day on or after today. */
function nextDate(today: string, month: number, day: number): string {
  const year = Number(today.slice(0, 4));
  const candidate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return candidate >= today ? candidate : `${year + 1}${candidate.slice(4)}`;
}

export function buildTeamSeed(now: Date = new Date()): TeamDoc {
  const today = toDateString(now);

  const requisitions: Requisition[] = [
    req(today, { id: "req-rn-lead", title: "Charge Nurse, Infusion Center", department: "Clinical Operations", hiringManager: "Renata Okafor", recruiter: "Milo Vance", location: "Columbus, OH", workerType: "employee", headcount: 3, filled: 1, priority: "critical", status: "open", openedDaysAgo: 52, targetInDays: -4, pipeline: { applied: 64, screening: 18, interviewing: 6, offer: 1 }, offersAccepted: 1, offersDeclined: 1 }),
    req(today, { id: "req-payroll", title: "Payroll Specialist", department: "Finance", hiringManager: "Grant Holloway", recruiter: "Ava Lindqvist", location: "Remote, US", workerType: "employee", headcount: 1, filled: 0, priority: "high", status: "open", openedDaysAgo: 34, targetInDays: 12, pipeline: { applied: 88, screening: 14, interviewing: 4, offer: 0 }, offersAccepted: 0, offersDeclined: 0 }),
    req(today, { id: "req-hris", title: "HRIS Analyst", department: "People Operations", hiringManager: "Dana Whitlock", recruiter: "Ava Lindqvist", location: "Hybrid, Columbus, OH", workerType: "employee", headcount: 1, filled: 0, priority: "high", status: "open", openedDaysAgo: 21, targetInDays: 35, pipeline: { applied: 41, screening: 9, interviewing: 3, offer: 1 }, offersAccepted: 0, offersDeclined: 0 }),
    req(today, { id: "req-csr", title: "Patient Support Representative", department: "Patient Services", hiringManager: "Lena Fairbanks", recruiter: "Milo Vance", location: "Onsite, Dayton, OH", workerType: "employee", headcount: 6, filled: 4, priority: "normal", status: "open", openedDaysAgo: 40, targetInDays: 20, pipeline: { applied: 132, screening: 22, interviewing: 8, offer: 2 }, offersAccepted: 4, offersDeclined: 1 }),
    req(today, { id: "req-data-eng", title: "Data Engineer (Contract)", department: "Technology", hiringManager: "Omar Castellano", recruiter: "Priya Natarajan", location: "Remote, US", workerType: "contractor", headcount: 2, filled: 1, priority: "normal", status: "open", openedDaysAgo: 18, targetInDays: 14, pipeline: { applied: 27, screening: 7, interviewing: 2, offer: 0 }, offersAccepted: 1, offersDeclined: 0 }),
    req(today, { id: "req-coder", title: "Medical Coder", department: "Revenue Cycle", hiringManager: "Imani Rusk", recruiter: "Priya Natarajan", location: "Remote, US", workerType: "employee", headcount: 2, filled: 0, priority: "high", status: "open", openedDaysAgo: 61, targetInDays: 6, pipeline: { applied: 35, screening: 6, interviewing: 1, offer: 0 }, offersAccepted: 0, offersDeclined: 2 }),
    req(today, { id: "req-trainer", title: "Clinical Systems Trainer (Contract)", department: "Technology", hiringManager: "Omar Castellano", recruiter: "Priya Natarajan", location: "Hybrid, Columbus, OH", workerType: "contractor", headcount: 1, filled: 0, priority: "normal", status: "on-hold", openedDaysAgo: 30, targetInDays: 45, pipeline: { applied: 12, screening: 3, interviewing: 0, offer: 0 }, offersAccepted: 0, offersDeclined: 0 }),
    req(today, { id: "req-benefits", title: "Benefits Coordinator", department: "People Operations", hiringManager: "Dana Whitlock", recruiter: "Ava Lindqvist", location: "Hybrid, Columbus, OH", workerType: "employee", headcount: 1, filled: 1, priority: "normal", status: "filled", openedDaysAgo: 47, targetInDays: -2, pipeline: { applied: 53, screening: 11, interviewing: 4, offer: 1 }, offersAccepted: 1, offersDeclined: 0 }),
  ];

  const hires: Hire[] = [
    // Started 6 days ago: the I-9 Section 2 deadline has passed. A compliance issue to fix today.
    hire(today, { id: "hire-jordan", name: "Jordan Pike", role: "Patient Support Representative", department: "Patient Services", manager: "Lena Fairbanks", workerType: "employee", startInDays: -6, requisitionId: "req-csr", open: ["i9-2", "everify", "benefits"] }),
    // Started 2 days ago: I-9 Section 2 due tomorrow or so.
    hire(today, { id: "hire-sana", name: "Sana Whitfield", role: "Benefits Coordinator", department: "People Operations", manager: "Dana Whitlock", workerType: "employee", startInDays: -2, requisitionId: "req-benefits", open: ["handbook"] }),
    // Starts in 4 days: pre-boarding in progress.
    hire(today, { id: "hire-marco", name: "Marco Ellison", role: "Charge Nurse, Infusion Center", department: "Clinical Operations", manager: "Renata Okafor", workerType: "employee", startInDays: 4, requisitionId: "req-rn-lead", open: ["equipment"] }),
    // Day 24: benefits enrollment window closing soon.
    hire(today, { id: "hire-ruth", name: "Ruth Abernathy", role: "Patient Support Representative", department: "Patient Services", manager: "Lena Fairbanks", workerType: "employee", startInDays: -24, requisitionId: "req-csr" }),
    // Contractor started 9 days ago without a W-9 on file.
    hire(today, { id: "hire-kenji", name: "Kenji Moreau", role: "Data Engineer (Contract)", department: "Technology", manager: "Omar Castellano", workerType: "contractor", startInDays: -9, contractMonths: 6, requisitionId: "req-data-eng", open: ["w9"] }),
    // Contractor starting in 11 days.
    hire(today, { id: "hire-adaeze", name: "Adaeze Brooks", role: "Revenue Cycle Consultant (Contract)", department: "Revenue Cycle", manager: "Imani Rusk", workerType: "contractor", startInDays: 11, contractMonths: 3 }),
  ];

  const compliance: ComplianceItem[] = [
    { id: "posters", title: "Labor law posters updated", detail: "Federal and state notices, posted where employees can see them and shared with remote staff", cadence: "annual", owner: "hr", dueDate: addDays(today, -2) },
    { id: "i9-audit", title: "Quarterly I-9 self-audit", detail: "Spot-check recent I-9s for missing fields and expired documents. Correct errors the right way, never backdate", cadence: "quarterly", owner: "hr", dueDate: addDays(today, 9) },
    { id: "harassment", title: "Harassment prevention training renewals", detail: "Some states require training on a set schedule. 41 employees are due", cadence: "annual", owner: "hr", dueDate: addDays(today, 21) },
    { id: "w2", title: "Forms W-2 to employees", detail: "Furnish to employees and file with the government by January 31", cadence: "annual", owner: "finance", dueDate: nextDate(today, 1, 31) },
    { id: "1099", title: "Forms 1099-NEC to contractors", detail: "Furnish to contractors paid $600 or more and file by January 31. Needs a W-9 on file for each", cadence: "annual", owner: "finance", dueDate: nextDate(today, 1, 31) },
    { id: "handbook", title: "Employee handbook annual review", detail: "Update policies for new state laws and collect acknowledgments", cadence: "annual", owner: "hr", dueDate: addDays(today, 45) },
    { id: "eeo1", title: "EEO-1 Component 1 report", detail: "Required for private employers with 100 or more employees. The filing window opens each spring", cadence: "annual", owner: "hr", dueDate: nextDate(today, 6, 1) },
  ];

  return { schemaVersion: TEAM_SCHEMA_VERSION, company: COMPANY, requisitions, hires, compliance, history: history(now) };
}
