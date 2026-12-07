import { createNote } from "@/lib/team/notes";
import { addDays, completeSteps, createHire, toDateString } from "@/lib/team/onboarding";
import {
  CANDIDATE_SOURCES,
  TEAM_SCHEMA_VERSION,
  type Candidate,
  type CandidateStage,
  type ComplianceItem,
  type Hire,
  type MonthlyStat,
  type Requisition,
  type TeamDoc,
  type TeamMember,
  type Worker,
} from "@/lib/team/schema";

/**
 * Fictional hiring team for the demo: a 600-person healthcare services
 * company. Every name is invented. Dates are relative to `now`, so the demo
 * always shows things due today, this week and overdue.
 */

const COMPANY = "Northbeam Health (fictional)";

/** HR, IT and Finance people who pick up onboarding steps. The first in each group gets new steps by default. */
const MEMBERS: TeamMember[] = [
  { id: "m-teresa", name: "Teresa Quintero", group: "hr" },
  { id: "m-malik", name: "Malik Odum", group: "hr" },
  { id: "m-sam", name: "Sam Reyes", group: "it" },
  { id: "m-noor", name: "Noor Haddad", group: "it" },
  { id: "m-elliot", name: "Elliot Brandt", group: "finance" },
];

/** A fictional personal email on the reserved example.com domain. */
const emailFor = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;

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
  h: { id: string; name: string; role: string; department: string; manager: string; workState: Hire["workState"]; workerType: Hire["workerType"]; startInDays: number; contractMonths?: number; requisitionId?: string; open?: string[]; stepsDone?: string[] },
): Hire {
  const startDate = addDays(today, h.startInDays);
  const base = createHire(
    {
      name: h.name,
      role: h.role,
      department: h.department,
      manager: h.manager,
      workerType: h.workerType,
      workState: h.workState,
      startDate,
      endDate: h.contractMonths ? addDays(startDate, h.contractMonths * 30) : undefined,
      email: emailFor(h.name),
    },
    h.id,
    MEMBERS,
  );
  const open = new Set((h.open ?? []).map((k) => `${h.id}-${k}`));
  // Steps finished early on tasks that aren't due yet, keyed like "accounts-email".
  const early = new Set((h.stepsDone ?? []).map((k) => `${h.id}-${k}`));
  return {
    ...base,
    requisitionId: h.requisitionId,
    tasks: base.tasks.map((t) =>
      t.dueDate < today && !open.has(t.id) ? completeSteps(t, t.dueDate) : t.steps?.some((s) => early.has(s.id)) ? completeSteps(t, addDays(today, -1), early) : t,
    ),
  };
}

const FIRST = ["Avery", "Blake", "Camila", "Darius", "Elena", "Farah", "Gideon", "Hana", "Isaac", "Jules", "Keira", "Luca", "Maya", "Nico", "Olive", "Parker", "Quinn", "Rosa", "Silas", "Tess", "Umar", "Vera", "Wes", "Ximena", "Yusuf", "Zara"];
const LAST = ["Ashford", "Bellamy", "Calloway", "Dunmore", "Everly", "Fontaine", "Greer", "Hartwell", "Iverson", "Jansen", "Kowal", "Lockhart", "Marlow", "Navarro", "Oakes", "Pemberton", "Quill", "Rowan", "Sterling", "Thorne", "Underhill", "Valez", "Whitmore", "Yardley"];

/**
 * Invented candidates for each requisition: how many sit in each stage, with
 * varied time in stage so some look stalled. Names are made up and unique.
 */
function candidates(today: string, hires: Hire[]): Candidate[] {
  const plan: [string, Partial<Record<CandidateStage, number>>][] = [
    ["req-rn-lead", { applied: 4, screening: 3, interviewing: 2, offer: 1 }],
    ["req-payroll", { applied: 5, screening: 2, interviewing: 2 }],
    ["req-hris", { applied: 3, screening: 2, interviewing: 1, offer: 1 }],
    ["req-csr", { applied: 6, screening: 3, interviewing: 2, offer: 1, "not-selected": 2 }],
    ["req-data-eng", { applied: 3, screening: 2, interviewing: 1 }],
    ["req-coder", { applied: 3, screening: 1, interviewing: 1, withdrew: 2 }],
    ["req-trainer", { applied: 2, screening: 1 }],
    ["req-benefits", { "not-selected": 3 }],
  ];
  const stageIndex: Record<CandidateStage, number> = { applied: 0, screening: 1, interviewing: 2, offer: 3, hired: 4, "not-selected": 2, withdrew: 3 };
  const out: Candidate[] = [];
  let n = 0;
  plan.forEach(([requisitionId, counts], r) => {
    for (const [stage, count] of Object.entries(counts) as [CandidateStage, number][]) {
      for (let i = 0; i < count; i++, n++) {
        const inStage = ((n * 5 + r * 3) % 13) + 1;
        const name = `${FIRST[n % FIRST.length]} ${LAST[(n * 7 + r) % LAST.length]}`;
        const stageChangedAt = addDays(today, -inStage);
        out.push({
          id: `cand-${n + 1}`,
          requisitionId,
          name,
          source: CANDIDATE_SOURCES[(n + r) % CANDIDATE_SOURCES.length],
          stage,
          appliedAt: addDays(stageChangedAt, -(stageIndex[stage] * 6 + 2)),
          stageChangedAt,
          ...linksFor(n, name),
          ...(stage === "offer" ? OFFERS[requisitionId] : {}),
        });
      }
    }
  });
  // People already hired came through the pipeline too.
  for (const h of hires) {
    if (!h.requisitionId) continue;
    out.push({
      id: `cand-${h.id}`,
      requisitionId: h.requisitionId,
      name: h.name,
      source: "Referral",
      stage: "hired",
      appliedAt: addDays(h.startDate, -40),
      stageChangedAt: addDays(h.startDate, -14),
      hireId: h.id,
    });
  }
  return out;
}

/** Some candidates share profile links, on reserved example domains so none point at a real person. */
function linksFor(n: number, name: string): Pick<Candidate, "links"> {
  if (n % 3 === 2) return {};
  const handle = name.toLowerCase().replace(/[^a-z]+/g, "-");
  return {
    links: {
      linkedin: `https://www.linkedin.example/in/${handle}`,
      ...(n % 4 === 0 ? { github: `https://github.example/${handle}` } : {}),
      ...(n % 5 === 1 ? { portfolio: `https://${handle}.example.com/` } : {}),
    },
  };
}

/** A few conversations, so mentions and sharing have something to show. Oldest first. */
function notes(doc: TeamDoc, now: Date) {
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const pick = (req: string, stage: CandidateStage) => doc.candidates.find((c) => c.requisitionId === req && c.stage === stage)!;
  const offer = pick("req-csr", "offer");
  const payroll = pick("req-payroll", "interviewing");
  const plan: [Parameters<typeof createNote>[1], number][] = [
    [{ subject: { kind: "hire", id: "hire-jordan" }, author: "Lena Fairbanks", body: "@Teresa Quintero Jordan brought his documents on day 1, but no one has verified the I-9 yet. Can HR finish Section 2 today?" }, 26],
    [{ subject: { kind: "candidate", id: payroll.id }, author: "Ava Lindqvist", body: `@Grant Holloway ${payroll.name.split(" ")[0]}'s second interview went well. Are you free Thursday for the final round?` }, 20],
    [{ subject: { kind: "hire", id: "hire-marco" }, author: "Renata Okafor", body: "@Sam Reyes Marco needs a second monitor for the charting station. Can it ship with the laptop?" }, 6],
    [{ subject: { kind: "candidate", id: offer.id }, author: "Milo Vance", body: `Shared ${offer.name} with @Lena Fairbanks: strong bilingual candidate. Can you confirm the offer by Friday?`, share: true }, 3],
  ];
  return plan.map(([input, h], i) => createNote(doc, input, `note-seed-${i + 1}`, hoursAgo(h)));
}

/** Offer pay for candidates with an offer out: hourly for hourly roles and contractors. */
const OFFERS: Record<string, Pick<Candidate, "salary" | "payRate" | "billRate">> = {
  "req-rn-lead": { salary: 94000 },
  "req-payroll": { salary: 62000 },
  "req-hris": { salary: 78000 },
  "req-csr": { payRate: 19.5 },
  "req-data-eng": { payRate: 78, billRate: 105 },
  "req-coder": { payRate: 26 },
  "req-trainer": { payRate: 55, billRate: 74 },
  "req-benefits": { salary: 58000 },
};

/** Pay for each seeded new hire. */
const HIRE_PAY: Record<string, Pick<Worker, "salary" | "payRate" | "billRate">> = {
  "hire-jordan": { payRate: 19.5 },
  "hire-sana": { salary: 58000 },
  "hire-marco": { salary: 92000 },
  "hire-ruth": { payRate: 19 },
  "hire-kenji": { payRate: 78, billRate: 105 },
  "hire-adaeze": { payRate: 70, billRate: 95 },
};

/**
 * Everyone on staff, new hires (linked to their checklists), and people who
 * have left. Two former employees have applied again, so recruiters see their
 * rehire status next to the candidate. Every name is invented.
 */
function workers(today: string, hires: Hire[], cands: Candidate[]): Worker[] {
  const staff = (id: string, name: string, title: string, department: string, manager: string | undefined, hireDate: string, salary: number): Worker => ({
    id: `w-${id}`,
    name,
    title,
    department,
    ...(manager ? { manager } : {}),
    workerType: "employee",
    hireDate,
    salary,
  });
  const fromHires: Worker[] = hires.map((h) => ({
    id: `w-${h.id}`,
    name: h.name,
    title: h.role,
    department: h.department,
    manager: h.manager,
    workerType: h.workerType,
    hireDate: h.startDate,
    ...(h.endDate ? { endDate: h.endDate } : {}),
    hireId: h.id,
    ...HIRE_PAY[h.id],
  }));
  const returning = (req: string, stage: CandidateStage) => cands.find((c) => c.requisitionId === req && c.stage === stage)!.name;
  return [
    staff("dana", "Dana Whitlock", "VP, People Operations", "People Operations", undefined, "2017-06-05", 158000),
    staff("teresa", "Teresa Quintero", "HR Manager", "People Operations", "Dana Whitlock", "2019-03-11", 96000),
    staff("malik", "Malik Odum", "HR Generalist", "People Operations", "Teresa Quintero", "2022-08-01", 71000),
    staff("milo", "Milo Vance", "Senior Recruiter", "People Operations", "Dana Whitlock", "2020-09-14", 79000),
    staff("ava", "Ava Lindqvist", "Recruiter", "People Operations", "Milo Vance", "2023-04-03", 72000),
    staff("priya", "Priya Natarajan", "Technical Recruiter", "People Operations", "Milo Vance", "2021-11-08", 76000),
    staff("grant", "Grant Holloway", "Controller", "Finance", undefined, "2016-02-22", 135000),
    staff("elliot", "Elliot Brandt", "Payroll Manager", "Finance", "Grant Holloway", "2018-10-01", 88000),
    staff("omar", "Omar Castellano", "Director of Technology", "Technology", undefined, "2018-01-15", 152000),
    staff("sam", "Sam Reyes", "IT Support Lead", "Technology", "Omar Castellano", "2020-05-18", 84000),
    staff("noor", "Noor Haddad", "IT Support Specialist", "Technology", "Sam Reyes", "2023-02-06", 62000),
    staff("renata", "Renata Okafor", "Director of Infusion Services", "Clinical Operations", undefined, "2017-09-25", 128000),
    staff("lena", "Lena Fairbanks", "Patient Services Manager", "Patient Services", undefined, "2021-03-01", 82000),
    staff("imani", "Imani Rusk", "Revenue Cycle Director", "Revenue Cycle", undefined, "2019-07-08", 118000),
    ...fromHires,
    // Leaving soon: the reason the Medical Coder requisition is urgent.
    { id: "w-glen", name: "Glen Hartley", title: "Medical Coder", department: "Revenue Cycle", manager: "Imani Rusk", workerType: "employee", hireDate: "2020-10-19", terminationDate: addDays(today, 12), rehire: "eligible", payRate: 27.5 },
    // Former employees who have applied again.
    { id: "w-returning-rn", name: returning("req-rn-lead", "applied"), title: "Registered Nurse, Infusion Center", department: "Clinical Operations", manager: "Renata Okafor", workerType: "employee", hireDate: "2021-04-12", terminationDate: "2024-09-27", rehire: "eligible", salary: 81000 },
    { id: "w-returning-coder", name: returning("req-coder", "screening"), title: "Medical Coder", department: "Revenue Cycle", manager: "Imani Rusk", workerType: "employee", hireDate: "2022-01-10", terminationDate: "2025-06-13", rehire: "check-with-hr", payRate: 24 },
    { id: "w-harper", name: "Harper Liang", title: "Payroll Specialist", department: "Finance", manager: "Elliot Brandt", workerType: "employee", hireDate: "2022-05-16", terminationDate: "2026-08-14", rehire: "eligible", salary: 61000 },
    { id: "w-bianca", name: "Bianca Torres", title: "Benefits Coordinator", department: "People Operations", manager: "Teresa Quintero", workerType: "employee", hireDate: "2023-01-09", terminationDate: "2026-09-30", rehire: "eligible", salary: 56000 },
    { id: "w-dylan", name: "Dylan Prescott", title: "Patient Support Representative", department: "Patient Services", manager: "Lena Fairbanks", workerType: "employee", hireDate: "2024-02-12", terminationDate: "2025-11-21", rehire: "not-eligible", payRate: 18 },
    { id: "w-rafael", name: "Rafael Okonkwo", title: "Data Engineer (Contract)", department: "Technology", manager: "Omar Castellano", workerType: "contractor", hireDate: "2025-09-02", endDate: "2026-03-31", terminationDate: "2026-03-31", rehire: "eligible", payRate: 75, billRate: 102 },
  ];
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
    req(today, { id: "req-rn-lead", title: "Charge Nurse, Infusion Center", department: "Clinical Operations", hiringManager: "Renata Okafor", recruiter: "Milo Vance", location: "Columbus, OH", workState: "OH", workerType: "employee", headcount: 3, filled: 1, priority: "critical", status: "open", openedDaysAgo: 52, targetInDays: -4, offersAccepted: 1, offersDeclined: 1 }),
    req(today, { id: "req-payroll", title: "Payroll Specialist", department: "Finance", hiringManager: "Grant Holloway", recruiter: "Ava Lindqvist", location: "Remote, US", workState: "TX", workerType: "employee", headcount: 1, filled: 0, priority: "high", status: "open", openedDaysAgo: 34, targetInDays: 12, offersAccepted: 0, offersDeclined: 0 }),
    req(today, { id: "req-hris", title: "HRIS Analyst", department: "People Operations", hiringManager: "Dana Whitlock", recruiter: "Ava Lindqvist", location: "Hybrid, Columbus, OH", workState: "OH", workerType: "employee", headcount: 1, filled: 0, priority: "high", status: "open", openedDaysAgo: 21, targetInDays: 35, offersAccepted: 0, offersDeclined: 0 }),
    req(today, { id: "req-csr", title: "Patient Support Representative", department: "Patient Services", hiringManager: "Lena Fairbanks", recruiter: "Milo Vance", location: "Onsite, Dayton, OH", workState: "OH", workerType: "employee", headcount: 6, filled: 4, priority: "normal", status: "open", openedDaysAgo: 40, targetInDays: 20, offersAccepted: 4, offersDeclined: 1 }),
    req(today, { id: "req-data-eng", title: "Data Engineer (Contract)", department: "Technology", hiringManager: "Omar Castellano", recruiter: "Priya Natarajan", location: "Remote, US", workState: "CA", workerType: "contractor", headcount: 2, filled: 1, priority: "normal", status: "open", openedDaysAgo: 18, targetInDays: 14, offersAccepted: 1, offersDeclined: 0 }),
    req(today, { id: "req-coder", title: "Medical Coder", department: "Revenue Cycle", hiringManager: "Imani Rusk", recruiter: "Priya Natarajan", location: "Remote, US", workState: "NY", workerType: "employee", headcount: 2, filled: 0, priority: "high", status: "open", openedDaysAgo: 61, targetInDays: 6, offersAccepted: 0, offersDeclined: 2 }),
    req(today, { id: "req-trainer", title: "Clinical Systems Trainer (Contract)", department: "Technology", hiringManager: "Omar Castellano", recruiter: "Priya Natarajan", location: "Hybrid, Columbus, OH", workState: "OH", workerType: "contractor", headcount: 1, filled: 0, priority: "normal", status: "on-hold", openedDaysAgo: 30, targetInDays: 45, offersAccepted: 0, offersDeclined: 0 }),
    req(today, { id: "req-benefits", title: "Benefits Coordinator", department: "People Operations", hiringManager: "Dana Whitlock", recruiter: "Ava Lindqvist", location: "Hybrid, Columbus, OH", workState: "OH", workerType: "employee", headcount: 1, filled: 1, priority: "normal", status: "filled", openedDaysAgo: 47, targetInDays: -2, offersAccepted: 1, offersDeclined: 0 }),
  ];

  const hires: Hire[] = [
    // Started 6 days ago: the I-9 Section 2 deadline has passed. A compliance issue to fix today.
    hire(today, { id: "hire-jordan", name: "Jordan Pike", role: "Patient Support Representative", department: "Patient Services", manager: "Lena Fairbanks", workState: "OH", workerType: "employee", startInDays: -6, requisitionId: "req-csr", open: ["i9-2", "everify", "benefits"] }),
    // Started 2 days ago: I-9 Section 2 due tomorrow or so.
    hire(today, { id: "hire-sana", name: "Sana Whitfield", role: "Benefits Coordinator", department: "People Operations", manager: "Dana Whitlock", workState: "OH", workerType: "employee", startInDays: -2, requisitionId: "req-benefits", open: ["handbook"] }),
    // Starts in 4 days: pre-boarding in progress.
    hire(today, { id: "hire-marco", name: "Marco Ellison", role: "Charge Nurse, Infusion Center", department: "Clinical Operations", manager: "Renata Okafor", workState: "OH", workerType: "employee", startInDays: 4, requisitionId: "req-rn-lead", open: ["equipment"], stepsDone: ["accounts-email"] }),
    // Day 24: benefits enrollment window closing soon.
    hire(today, { id: "hire-ruth", name: "Ruth Abernathy", role: "Patient Support Representative", department: "Patient Services", manager: "Lena Fairbanks", workState: "OH", workerType: "employee", startInDays: -24, requisitionId: "req-csr" }),
    // Contractor started 9 days ago without a W-9 on file.
    hire(today, { id: "hire-kenji", name: "Kenji Moreau", role: "Data Engineer (Contract)", department: "Technology", manager: "Omar Castellano", workState: "CA", workerType: "contractor", startInDays: -9, contractMonths: 6, requisitionId: "req-data-eng", open: ["w9"] }),
    // Contractor starting in 11 days.
    hire(today, { id: "hire-adaeze", name: "Adaeze Brooks", role: "Revenue Cycle Consultant (Contract)", department: "Revenue Cycle", manager: "Imani Rusk", workState: "MA", workerType: "contractor", startInDays: 11, contractMonths: 3 }),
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

  const cands = candidates(today, hires);
  const doc: TeamDoc = {
    schemaVersion: TEAM_SCHEMA_VERSION,
    company: COMPANY,
    members: MEMBERS,
    requisitions,
    candidates: cands,
    hires,
    workers: workers(today, hires, cands),
    compliance,
    notes: [],
    history: history(now),
  };
  return { ...doc, notes: notes(doc, now) };
}
